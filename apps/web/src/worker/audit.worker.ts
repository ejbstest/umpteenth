/**
 * Everything that touches conversations runs here: parsing, redaction, the rules, the semantic
 * pass and fix generation. The page receives summaries, reports and fixes.
 */
import { createAuditApi } from '@umpteenth/analyze';
import { generateFixes, pastPrompts, type Fixes, type FixesOptions, type PastPrompt } from '@umpteenth/fixes';
import { expose } from 'comlink';

const audit = createAuditApi();

const api = {
  ...audit,
  async fixes(opts: FixesOptions = {}): Promise<Fixes> {
    const report = await audit.report();
    if (!report) throw new Error('Run the audit first.');
    return generateFixes(report, await audit.conversations(), opts);
  },
  /** Your opening requests from conversations with follow-ups, for the before-and-after check. */
  async prompts(limit = 6): Promise<PastPrompt[]> {
    const report = await audit.report();
    if (!report) return [];
    return pastPrompts(report, await audit.conversations(), limit);
  },
};

export type WorkerApi = typeof api;
expose(api);
