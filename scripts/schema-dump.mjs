#!/usr/bin/env node
/**
 * Prints the structure of JSON or JSONL files without their content: field paths, value types,
 * how often each appears, and short type labels (such as "user" or "tool_use") for a few
 * discriminator fields. Message text, file paths and other values are never printed.
 *
 *   node scripts/schema-dump.mjs <file-or-folder>... [--max-files 200]
 *
 * Use it to compare a real export against docs/formats/*.md without sharing the export.
 */
import { createReadStream, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const args = process.argv.slice(2);
const maxIdx = args.indexOf('--max-files');
const maxFiles = maxIdx >= 0 ? Number(args.splice(maxIdx, 2)[1]) : 200;

// Fields whose values are labels, not content. Only values that look like identifiers are kept.
const ENUM_KEYS = new Set(['type', 'role', 'sender', 'subtype', 'level', 'userType', 'stop_reason', 'content_type', 'originator', 'status', 'operation']);
const IDENT = /^[A-Za-z_][A-Za-z0-9_.-]{0,40}$/;
const SAFE_KEY = /^[A-Za-z_][A-Za-z0-9_]{0,40}$/;

const fields = new Map(); // path → { types: Map<type,count>, enums: Map<value,count> }
let records = 0;
let badLines = 0;

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

function note(path, v, key) {
  let f = fields.get(path);
  if (!f) fields.set(path, (f = { types: new Map(), enums: new Map() }));
  const t = typeOf(v);
  f.types.set(t, (f.types.get(t) ?? 0) + 1);
  if (t === 'string' && ENUM_KEYS.has(key) && IDENT.test(v)) f.enums.set(v, (f.enums.get(v) ?? 0) + 1);
}

function walk(v, path, key, depth) {
  note(path || '(root)', v, key);
  if (depth > 8) return;
  if (Array.isArray(v)) for (const x of v.slice(0, 50)) walk(x, `${path}[]`, key, depth + 1);
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      const name = SAFE_KEY.test(k) ? k : '<key>';
      walk(x, path ? `${path}.${name}` : name, k, depth + 1);
    }
  }
}

function listFiles(p) {
  const s = statSync(p);
  if (s.isFile()) return [p];
  return readdirSync(p).flatMap((f) => listFiles(join(p, f)));
}

const files = args
  .flatMap(listFiles)
  .filter((f) => /\.(jsonl?|ndjson)$/.test(f))
  .map((f) => ({ f, m: statSync(f).mtimeMs }))
  .sort((a, b) => b.m - a.m)
  .slice(0, maxFiles)
  .map((x) => x.f);

for (const file of files) {
  if (file.endsWith('.json')) {
    const chunks = [];
    for await (const c of createReadStream(file)) chunks.push(c);
    try {
      const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      for (const r of Array.isArray(v) ? v : [v]) {
        records++;
        walk(r, '', '', 0);
      }
    } catch {
      badLines++;
    }
    continue;
  }
  const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    try {
      records++;
      walk(JSON.parse(line), '', '', 0);
    } catch {
      badLines++;
    }
  }
}

console.log(`files: ${files.length}, records: ${records}, unparseable: ${badLines}`);
for (const [path, f] of [...fields].sort((a, b) => a[0].localeCompare(b[0]))) {
  const types = [...f.types].map(([t, n]) => `${t}:${n}`).join(' ');
  const enums = f.enums.size ? `  {${[...f.enums].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([e, n]) => `${e}:${n}`).join(', ')}}` : '';
  console.log(`${path}  ${types}${enums}`);
}
