import { describe, expect, it } from 'vitest';
import { KEYS_KEY, SETTINGS_KEY } from '../src/security/policy';
import { migrateLocalStorage, RENAMED_DATABASES, RENAMED_LOCAL_KEYS, SHARE_URL_RENAME } from '../src/storage/migrate';

function memory(entries: [string, string][] = []) {
  const m = new Map(entries);
  return { m, store: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } };
}
const [oldSettings, newSettings] = RENAMED_LOCAL_KEYS[0]!;
const [oldKeys, newKeys] = RENAMED_LOCAL_KEYS[1]!;

describe('moving local data to the new name', () => {
  it('renames to the keys the app reads, and to the databases it opens', () => {
    expect(newSettings).toBe(SETTINGS_KEY);
    expect(newKeys).toBe(KEYS_KEY);
    expect(RENAMED_DATABASES.map(([, to]) => to)).toEqual(['umpteenth', 'umpteenth-keys', 'umpteenth-embeddings']);
    for (const [from, to] of [...RENAMED_LOCAL_KEYS, ...RENAMED_DATABASES]) expect(from).not.toBe(to);
  });

  it('copies settings and saved-key providers, then deletes the old keys', () => {
    const settings = { offline: true, redactNames: ['Priya'], semantic: { enabled: true }, shareUrl: SHARE_URL_RENAME[0] };
    const { m, store } = memory([
      [oldSettings, JSON.stringify(settings)],
      [oldKeys, '["anthropic"]'],
      ['unrelated', 'kept'],
    ]);
    expect(migrateLocalStorage(store, RENAMED_LOCAL_KEYS, SHARE_URL_RENAME)).toBe(2);
    expect(m.has(oldSettings)).toBe(false);
    expect(m.has(oldKeys)).toBe(false);
    // The old share-card placeholder becomes the real address; everything else is unchanged.
    expect(JSON.parse(m.get(newSettings)!)).toEqual({ ...settings, shareUrl: 'umpteenth.app' });
    expect(m.get(newKeys)).toBe('["anthropic"]');
    expect(m.get('unrelated')).toBe('kept');
  });

  it('never overwrites data already saved under the new name, and is safe to run again', () => {
    const { m, store } = memory([
      [oldSettings, '{"offline":true}'],
      [newSettings, '{"offline":false}'],
    ]);
    expect(migrateLocalStorage(store, RENAMED_LOCAL_KEYS, SHARE_URL_RENAME)).toBe(0);
    expect(m.get(newSettings)).toBe('{"offline":false}');
    expect(m.has(oldSettings)).toBe(false);
    expect(migrateLocalStorage(store, RENAMED_LOCAL_KEYS, SHARE_URL_RENAME)).toBe(0);
    expect([...m.keys()]).toEqual([newSettings]);
  });

  it('copies values that are not JSON as they are, and survives blocked storage', () => {
    const { m, store } = memory([[oldKeys, 'not json']]);
    migrateLocalStorage(store, RENAMED_LOCAL_KEYS, SHARE_URL_RENAME);
    expect(m.get(newKeys)).toBe('not json');
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => undefined, removeItem: () => undefined };
    expect(migrateLocalStorage(blocked, RENAMED_LOCAL_KEYS, SHARE_URL_RENAME)).toBe(0);
  });
});
