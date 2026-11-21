import type { AuditReport } from '@afterword/analyze';
import { openDB, type IDBPDatabase } from 'idb';

/** A finished audit, kept in this browser so you can compare it with a later one. */
export interface SavedAudit {
  id: string;
  savedAt: string;
  label: string;
  /** The report without per-message hits, which a comparison does not need. */
  report: Omit<AuditReport, 'hits'>;
}

let dbp: Promise<IDBPDatabase> | undefined;
function db() {
  dbp ??= openDB('afterword', 1, {
    upgrade(d) {
      if (!d.objectStoreNames.contains('audits')) d.createObjectStore('audits', { keyPath: 'id' });
    },
    // Another tab's "Delete all data" closes this connection instead of waiting behind it.
    blocking() {
      void dbp?.then((d) => d.close());
      dbp = undefined;
    },
  });
  return dbp;
}

export async function saveAudit(report: AuditReport, label: string): Promise<SavedAudit> {
  const { hits: _hits, ...rest } = report;
  const a: SavedAudit = { id: `audit-${Date.now()}`, savedAt: new Date().toISOString(), label, report: rest };
  await (await db()).put('audits', a);
  return a;
}

export async function listAudits(): Promise<SavedAudit[]> {
  try {
    return ((await (await db()).getAll('audits')) as SavedAudit[]).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch {
    return [];
  }
}

export async function deleteAudit(id: string): Promise<void> {
  await (await db()).delete('audits', id);
}

/** Deletes everything Afterword stored in this browser: audits, keys, embeddings, model files, settings. */
export async function deleteAllData(): Promise<void> {
  (await dbp)?.close();
  dbp = undefined;
  const names = ['afterword', 'afterword-keys', 'afterword-embeddings'];
  try {
    const all = await indexedDB.databases?.();
    for (const d of all ?? []) if (d.name && (d.name.startsWith('afterword') || d.name.startsWith('webllm') || d.name.startsWith('transformers'))) names.push(d.name);
  } catch {
    /* databases() is not available everywhere */
  }
  await Promise.all(
    [...new Set(names)].map(
      (name) =>
        new Promise<void>((resolve) => {
          const req = indexedDB.deleteDatabase(name);
          req.onsuccess = req.onerror = req.onblocked = () => resolve();
        }),
    ),
  );
  try {
    for (const key of await caches.keys()) await caches.delete(key);
  } catch {
    /* Cache API may be unavailable */
  }
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
}
