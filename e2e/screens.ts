import type { Page } from '@playwright/test';
import { open, seededZip, upload } from './helpers';

/** Every screen and state, ready to check. `setup` brings the page to the state. */
export const SCREENS: { name: string; setup: (page: Page) => Promise<void> }[] = [
  { name: 'landing', setup: (p) => open(p, '/') },
  { name: 'import', setup: (p) => open(p, '/import') },
  {
    name: 'import-summary',
    setup: async (p) => {
      await open(p, '/import');
      await upload(p, 'chatgpt-export.zip', seededZip());
      await p.getByRole('heading', { name: /conversations found/ }).waitFor({ timeout: 30_000 });
    },
  },
  {
    name: 'import-error',
    setup: async (p) => {
      await open(p, '/import');
      await upload(p, 'notes.pdf', Buffer.from('%PDF-1.7'), 'application/pdf');
      await p.getByRole('heading', { name: 'That file could not be used' }).waitFor();
    },
  },
  { name: 'report', setup: (p) => open(p, '/report?demo') },
  {
    name: 'pattern-drawer',
    setup: async (p) => {
      await open(p, '/report?demo');
      await p.getByRole('button', { name: /^See all \d+ with details$/ }).click();
      await p.getByRole('dialog').waitFor();
    },
  },
  { name: 'fixes', setup: (p) => open(p, '/fixes?demo') },
  { name: 'share', setup: (p) => open(p, '/share?demo') },
  { name: 'compare', setup: (p) => open(p, '/compare?demo') },
  { name: 'compare-empty', setup: (p) => open(p, '/compare') },
  { name: 'settings', setup: (p) => open(p, '/settings') },
  { name: 'privacy', setup: (p) => open(p, '/privacy') },
  { name: 'no-audit', setup: (p) => open(p, '/report') },
  { name: 'not-found', setup: (p) => open(p, '/nowhere') },
];
