import { openDB, type IDBPDatabase } from 'idb';
import type { Embedder } from './embedder';

/** Stores embeddings so re-running an audit does not embed the same message twice. */
export interface EmbeddingCache {
  getMany(keys: string[]): Promise<(Float32Array | undefined)[]>;
  setMany(entries: [string, Float32Array][]): Promise<void>;
  clear(): Promise<void>;
}

export class MemoryEmbeddingCache implements EmbeddingCache {
  private map = new Map<string, Float32Array>();
  async getMany(keys: string[]) {
    return keys.map((k) => this.map.get(k));
  }
  async setMany(entries: [string, Float32Array][]) {
    for (const [k, v] of entries) this.map.set(k, v);
  }
  async clear() {
    this.map.clear();
  }
  get size() {
    return this.map.size;
  }
}

const STORE = 'vectors';

/** IndexedDB cache. Keys hash the text, so the store never holds message text. */
export class IdbEmbeddingCache implements EmbeddingCache {
  private constructor(private readonly db: IDBPDatabase) {}

  static async open(name = 'umpteenth-embeddings'): Promise<IdbEmbeddingCache> {
    const db: IDBPDatabase = await openDB(name, 1, {
      upgrade(d) {
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
      },
      // Close when "Delete all data" asks, so the deletion is not blocked by this connection.
      blocking() {
        db.close();
      },
    });
    return new IdbEmbeddingCache(db);
  }

  async getMany(keys: string[]) {
    const tx = this.db.transaction(STORE, 'readonly');
    const out = await Promise.all(keys.map((k) => tx.store.get(k) as Promise<ArrayBuffer | undefined>));
    await tx.done;
    return out.map((b) => (b ? new Float32Array(b) : undefined));
  }

  async setMany(entries: [string, Float32Array][]) {
    const tx = this.db.transaction(STORE, 'readwrite');
    await Promise.all(entries.map(([k, v]) => tx.store.put(v.slice().buffer, k)));
    await tx.done;
  }

  async clear() {
    await this.db.clear(STORE);
  }

  close() {
    this.db.close();
  }
}

/** SHA-256 of model, dimensions and text, as hex. */
export async function embeddingKey(modelId: string, dims: number, text: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${modelId}\u0000${dims}\u0000${text}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Embeds texts, reading and filling the cache. Calls onProgress after each batch. */
export async function embedWithCache(
  embedder: Embedder,
  texts: string[],
  cache?: EmbeddingCache,
  onProgress?: (done: number, total: number) => void,
  batch = 64,
): Promise<{ vectors: Float32Array[]; fromCache: number }> {
  const keys = await Promise.all(texts.map((t) => embeddingKey(embedder.model.id, embedder.model.dims, t)));
  const cached = cache ? await cache.getMany(keys) : texts.map(() => undefined);
  const vectors: Float32Array[] = new Array(texts.length);
  const todo: number[] = [];
  cached.forEach((v, i) => {
    if (v) vectors[i] = v;
    else todo.push(i);
  });
  const fromCache = texts.length - todo.length;
  onProgress?.(fromCache, texts.length);
  for (let s = 0; s < todo.length; s += batch) {
    const idx = todo.slice(s, s + batch);
    const out = await embedder.embed(idx.map((i) => texts[i]!));
    idx.forEach((i, j) => (vectors[i] = out[j]!));
    if (cache) await cache.setMany(idx.map((i, j) => [keys[i]!, out[j]!]));
    onProgress?.(fromCache + Math.min(todo.length, s + batch), texts.length);
  }
  return { vectors, fromCache };
}
