/**
 * API keys are stored only in this browser, encrypted with a passphrase you choose:
 * PBKDF2 (SHA-256, 600,000 iterations, random 16-byte salt) derives an AES-GCM 256-bit key;
 * each save uses a fresh 12-byte IV. The passphrase is never stored.
 */
import { openDB, type IDBPDatabase } from 'idb';
import type { ProviderId } from './types';

export const PBKDF2_ITERATIONS = 600_000;

export interface EncryptedKey {
  provider: ProviderId;
  salt: string;
  iv: string;
  ciphertext: string;
  /** Last four characters, so you can tell keys apart without decrypting. */
  hint: string;
  savedAt: string;
}

export interface KeyStorage {
  get(provider: ProviderId): Promise<EncryptedKey | undefined>;
  put(record: EncryptedKey): Promise<void>;
  delete(provider: ProviderId): Promise<void>;
  list(): Promise<EncryptedKey[]>;
  clear(): Promise<void>;
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export function checkPassphrase(passphrase: string): string | undefined {
  if (passphrase.length < 8) return 'Use a passphrase of at least 8 characters.';
  return undefined;
}

export async function encryptKey(provider: ProviderId, apiKey: string, passphrase: string): Promise<EncryptedKey> {
  const problem = checkPassphrase(passphrase);
  if (problem) throw new Error(problem);
  if (!apiKey.trim()) throw new Error('Paste your API key first.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(apiKey.trim())));
  return { provider, salt: b64(salt), iv: b64(iv), ciphertext: b64(ciphertext), hint: apiKey.trim().slice(-4), savedAt: new Date().toISOString() };
}

export async function decryptKey(record: EncryptedKey, passphrase: string): Promise<string> {
  const key = await deriveKey(passphrase, unb64(record.salt));
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(record.iv) as BufferSource }, key, unb64(record.ciphertext) as BufferSource);
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error('That passphrase did not unlock your key. Try again, or delete the key and save it again.');
  }
}

export class MemoryKeyStorage implements KeyStorage {
  private m = new Map<ProviderId, EncryptedKey>();
  async get(p: ProviderId) {
    return this.m.get(p);
  }
  async put(r: EncryptedKey) {
    this.m.set(r.provider, r);
  }
  async delete(p: ProviderId) {
    this.m.delete(p);
  }
  async list() {
    return [...this.m.values()];
  }
  async clear() {
    this.m.clear();
  }
}

export class IdbKeyStorage implements KeyStorage {
  private constructor(private readonly db: IDBPDatabase) {}
  static async open(name = 'afterword-keys'): Promise<IdbKeyStorage> {
    const db: IDBPDatabase = await openDB(name, 1, {
      upgrade(d) {
        if (!d.objectStoreNames.contains('keys')) d.createObjectStore('keys', { keyPath: 'provider' });
      },
      // Let "Delete all data" (or a newer version in another tab) remove the database instead of
      // waiting forever behind this open connection.
      blocking() {
        db.close();
      },
    });
    return new IdbKeyStorage(db);
  }
  async get(p: ProviderId) {
    return (await this.db.get('keys', p)) as EncryptedKey | undefined;
  }
  async put(r: EncryptedKey) {
    await this.db.put('keys', r);
  }
  async delete(p: ProviderId) {
    await this.db.delete('keys', p);
  }
  async list() {
    return (await this.db.getAll('keys')) as EncryptedKey[];
  }
  async clear() {
    await this.db.clear('keys');
  }
}

/** Saves a key, encrypted. */
export async function saveKey(storage: KeyStorage, provider: ProviderId, apiKey: string, passphrase: string): Promise<EncryptedKey> {
  const record = await encryptKey(provider, apiKey, passphrase);
  await storage.put(record);
  return record;
}

/** Unlocks a saved key for one request. The plain key is never stored. */
export async function unlockKey(storage: KeyStorage, provider: ProviderId, passphrase: string): Promise<string> {
  const record = await storage.get(provider);
  if (!record) throw new Error('No key is saved for this provider. Add one in Settings.');
  return decryptKey(record, passphrase);
}
