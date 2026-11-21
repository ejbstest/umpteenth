/**
 * Imported first by main.tsx, so settings move to their new keys before any store reads them.
 * (In production /boot.js has already done this; running it again changes nothing.)
 */
import { migrateLocalStorage, RENAMED_LOCAL_KEYS, SHARE_URL_RENAME } from './migrate';

try {
  migrateLocalStorage(localStorage, RENAMED_LOCAL_KEYS, SHARE_URL_RENAME);
} catch {
  /* storage blocked */
}
