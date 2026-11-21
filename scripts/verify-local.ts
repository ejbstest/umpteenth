/**
 * Parses real exports on this machine and prints counts only: never message text, titles,
 * project names or file names. Use it on files in private/ to check parser coverage.
 *
 *   pnpm exec tsx scripts/verify-local.ts <file-or-folder>... [--beta]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseExport, type ParseResult } from '../packages/parsers/src/index';

const args = process.argv.slice(2);
const beta = args.includes('--beta');
const list = (p: string): string[] => (statSync(p).isFile() ? [p] : readdirSync(p).flatMap((f) => list(join(p, f))));
const files = args.filter((a) => a !== '--beta').flatMap(list).filter((f) => /\.(zip|json|jsonl|md)$/i.test(f));

const count = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
const providers = new Map<string, number>();
const roles = new Map<string, number>();
const blocks = new Map<string, number>();
const warnings = new Map<string, number>();
let conversations = 0;
let messages = 0;
let skipped = 0;
let untitled = 0;
let undated = 0;
let withProject = 0;
let edits = 0;
let regenerations = 0;

for (const f of files) {
  const r: ParseResult = await parseExport(new Uint8Array(readFileSync(f)), { enableBeta: beta, fileName: 'input' });
  skipped += r.stats.skipped;
  for (const w of r.warnings) count(warnings, w.replace(/^[^:]*\.(json|jsonl|md|txt):/, '<file>:').replace(/^input:/, '<file>:').replace(/\d+/g, 'N'));
  for (const c of r.conversations) {
    conversations++;
    count(providers, c.provider);
    if (!c.title || c.title === 'Untitled') untitled++;
    if (!c.createdAt) undated++;
    if (c.project) withProject++;
    edits += c.edits ?? 0;
    regenerations += c.regenerations ?? 0;
    for (const m of c.messages) {
      messages++;
      count(roles, m.role);
      for (const b of m.blocks) count(blocks, b.type);
    }
  }
}

const fmt = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ');
console.log(`files ${files.length}, conversations ${conversations} (${fmt(providers)})`);
console.log(`messages ${messages}, skipped ${skipped} (${messages + skipped ? ((100 * skipped) / (messages + skipped)).toFixed(2) : '0'}%)`);
console.log(`roles: ${fmt(roles)}`);
console.log(`blocks: ${fmt(blocks)}`);
console.log(`untitled ${untitled}, undated ${undated}, with project ${withProject}, edits ${edits}, regenerations ${regenerations}`);
console.log('warnings:');
for (const [w, n] of [...warnings].sort((a, b) => b[1] - a[1])) console.log(`  ${n} × ${w}`);
