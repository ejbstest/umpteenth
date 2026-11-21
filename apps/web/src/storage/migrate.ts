/**
 * One-time move of local data from the product's former name, Afterword, to Umpteenth (renamed
 * 2026-11-21; see docs/DECISIONS.md). Settings, the list of providers with saved keys, saved audits,
 * encrypted keys and cached embeddings are copied to the new names, then the old ones are deleted.
 * Nothing leaves the browser. This is the only code that names the old keys.
 *
 * `migrateLocalStorage` also runs inside /boot.js (written from its source text at build time), so
 * the page's security policy is built from your migrated settings on the first load. It must not
 * use anything outside its own body and parameters.
 */

/** [old, new] localStorage keys. Settings come first. */
export const RENAMED_LOCAL_KEYS: [string, string][] = [
  ['afterword.settings.v1', 'umpteenth.settings.v1'],
  ['afterword.keys.v1', 'umpteenth.keys.v1'],
];

/** [old, new] IndexedDB databases: saved audits, encrypted API keys, cached embeddings. */
export const RENAMED_DATABASES: [string, string][] = [
  ['afterword', 'umpteenth'],
  ['afterword-keys', 'umpteenth-keys'],
  ['afterword-embeddings', 'umpteenth-embeddings'],
];

/** Service worker caches under the old name hold only rebuildable files; they are deleted. */
export const LEGACY_CACHE_PREFIX = 'afterword-';

/** The share card's old placeholder address, saved with your settings, becomes the real one. */
export const SHARE_URL_RENAME: [string, string] = ['[afterword URL]', 'umpteenth.app'];

/** Set once the databases have moved, so later visits skip the check. */
export const MIGRATED_KEY = 'umpteenth.migrated.v1';

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * Copies each old key to its new name unless the new one already exists, then removes the old key.
 * Returns how many values were copied.
 */
export function migrateLocalStorage(store: KeyValueStore, renames: [string, string][], shareUrl: [string, string]): number {
  let copied = 0;
  for (const [from, to] of renames) {
    let old: string | null;
    try {
      old = store.getItem(from);
    } catch {
      continue;
    }
    if (old === null) continue;
    try {
      if (store.getItem(to) === null) {
        let value = old;
        try {
          const parsed = JSON.parse(old) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && (parsed as { shareUrl?: unknown }).shareUrl === shareUrl[0]) {
            value = JSON.stringify({ ...(parsed as object), shareUrl: shareUrl[1] });
          }
        } catch {
          /* not JSON: copied as it is */
        }
        store.setItem(to, value);
        copied++;
      }
      store.removeItem(from);
    } catch {
      /* storage full or blocked: leave the old key for next time */
    }
  }
  return copied;
}

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
  });
}

function deleteDatabase(idb: IDBFactory, name: string): Promise<void> {
  return new Promise((resolve) => {
    const req = idb.deleteDatabase(name);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}

/** Opens a database only if it exists: returns undefined (and leaves nothing behind) otherwise. */
function openExisting(idb: IDBFactory, name: string): Promise<IDBDatabase | undefined> {
  return new Promise((resolve, reject) => {
    let created = false;
    const req = idb.open(name);
    req.onupgradeneeded = (e) => {
      if (e.oldVersion === 0) {
        created = true;
        req.transaction?.abort();
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = (e) => {
      if (created) {
        e.preventDefault();
        resolve(undefined);
      } else reject(req.error ?? new Error(`Could not open ${name}`));
    };
  });
}

interface StoreCopy {
  name: string;
  keyPath: string | string[] | null;
  autoIncrement: boolean;
  records: { key: IDBValidKey; value: unknown }[];
}

async function readAll(db: IDBDatabase): Promise<StoreCopy[]> {
  const names = Array.from(db.objectStoreNames);
  if (!names.length) return [];
  const tx = db.transaction(names, 'readonly');
  return Promise.all(
    names.map(async (name) => {
      const store = tx.objectStore(name);
      const [keys, values] = await Promise.all([done(store.getAllKeys()), done(store.getAll())]);
      return { name, keyPath: store.keyPath, autoIncrement: store.autoIncrement, records: keys.map((key, i) => ({ key, value: values[i] })) };
    }),
  );
}

async function writeAll(idb: IDBFactory, name: string, version: number, stores: StoreCopy[]): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = idb.open(name, version);
    req.onupgradeneeded = () => {
      for (const s of stores) if (!req.result.objectStoreNames.contains(s.name)) req.result.createObjectStore(s.name, { keyPath: s.keyPath, autoIncrement: s.autoIncrement });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error(`Could not open ${name}`));
  });
  try {
    const present = stores.filter((s) => db.objectStoreNames.contains(s.name));
    if (!present.length) return;
    const tx = db.transaction(
      present.map((s) => s.name),
      'readwrite',
    );
    const committed = finished(tx);
    for (const s of present) {
      const store = tx.objectStore(s.name);
      // Data already saved under the new name wins; old records only fill an empty store.
      const count = await done(store.count());
      if (count > 0) continue;
      for (const r of s.records) {
        if (s.keyPath === null) store.put(r.value, r.key);
        else store.put(r.value);
      }
    }
    await committed;
  } finally {
    db.close();
  }
}

/** Moves each old database to its new name, then deletes the old one. Returns the names moved. */
export async function migrateDatabases(idb: IDBFactory, renames: [string, string][]): Promise<string[]> {
  let existing: Set<string> | undefined;
  try {
    existing = new Set(((await idb.databases?.()) ?? []).map((d) => d.name ?? ''));
  } catch {
    existing = undefined;
  }
  const moved: string[] = [];
  for (const [from, to] of renames) {
    if (existing && !existing.has(from)) continue;
    const src = await openExisting(idb, from);
    if (!src) {
      // Probing may have created an empty database; make sure nothing is left behind.
      await deleteDatabase(idb, from);
      continue;
    }
    try {
      const stores = await readAll(src);
      const version = src.version;
      src.close();
      if (stores.length) await writeAll(idb, to, version, stores);
      await deleteDatabase(idb, from);
      moved.push(from);
    } finally {
      src.close();
    }
  }
  return moved;
}

/** Everything, once per browser: local keys, databases, and old caches. Never throws. */
export async function migrateStorage(): Promise<void> {
  try {
    migrateLocalStorage(localStorage, RENAMED_LOCAL_KEYS, SHARE_URL_RENAME);
  } catch {
    /* storage blocked */
  }
  try {
    if (localStorage.getItem(MIGRATED_KEY)) return;
  } catch {
    /* storage blocked: check the databases anyway */
  }
  try {
    if (typeof indexedDB !== 'undefined') await migrateDatabases(indexedDB, RENAMED_DATABASES);
    if (typeof caches !== 'undefined') for (const k of await caches.keys()) if (k.startsWith(LEGACY_CACHE_PREFIX)) await caches.delete(k);
    localStorage.setItem(MIGRATED_KEY, '1');
  } catch {
    /* try again on the next visit */
  }
}
