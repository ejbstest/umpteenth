/**
 * Everything that touches conversations runs here: parsing, redaction, the rules, the semantic
 * pass and fix generation. The page receives summaries, reports and fixes.
 */
import { createAuditApi } from '@afterword/analyze';
import { generateFixes, type Fixes, type FixesOptions } from '@afterword/fixes';
import { expose } from 'comlink';

const audit = createAuditApi();

const api = {
  ...audit,
  async fixes(opts: FixesOptions = {}): Promise<Fixes> {
    const report = await audit.report();
    if (!report) throw new Error('Run the audit first.');
    return generateFixes(report, await audit.conversations(), opts);
  },
};

export type WorkerApi = typeof api;
expose(api);
