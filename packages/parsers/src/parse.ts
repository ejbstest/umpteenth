import { Unzip, UnzipInflate } from 'fflate';
import { providerOfKind, recordKind } from './detect';
import { chatgptCollector } from './providers/chatgpt';
import { ClaudeCodeCollector } from './providers/claude-code';
import { ClaudeCollector, readClaudeProject } from './providers/claude';
import { CodexCollector } from './providers/codex';
import { GeminiCollector } from './providers/gemini';
import { GenericCollector } from './providers/generic';
import { looksLikePerplexity, parseMarkdownThread } from './providers/markdown';
import { PerplexityCollector } from './providers/perplexity';
import type { AdapterContext, Collector } from './providers/types';
import { computeStats } from './stats';
import { JsonArraySplitter, LineSplitter } from './stream/json-array';
import { isZip, toChunkSource } from './stream/input';
import { BETA_PROVIDERS, type NormalizedConversation, type ParseInput, type ParseOptions, type ParseResult, type Provider } from './types';
import { isObject, WarningCounter } from './util';

const PROVIDER_LABEL: Record<string, string> = {
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  'claude-code': 'Claude Code',
  codex: 'Codex CLI',
  gemini: 'Gemini',
  perplexity: 'Perplexity',
  generic: 'generic',
};

export function providerLabel(p: string): string {
  return PROVIDER_LABEL[p] ?? p;
}

// Zip entries that never hold conversations. users.json holds account details and is never read.
const SKIP_ENTRY = /(^|\/)(__MACOSX\/|\.DS_Store$|users?\.json$|login_history\.json$|message_feedback\.json$|shared_conversations\.json$|model_comparisons\.json$|chat\.html$)/i;
const READ_ENTRY = /\.(json|jsonl|ndjson|md|markdown|txt)$/i;

const decoder = new TextDecoder();
const SNIFF_BYTES = 64 * 1024;

class Session {
  conversations: NormalizedConversation[] = [];
  warnings = new WarningCounter();
  skipped = 0;
  projects = new Map<string, string>();
  private shared = new Map<string, Collector>();
  private perFile: Collector[] = [];
  betaBlocked = new Map<string, number>();
  recognized = 0;
  /** Providers whose records were recognized, even if they produced no conversations. */
  seenProviders = new Map<string, number>();
  /** Set when a heuristic reader (Markdown) produced conversations. */
  usedHeuristic = false;

  constructor(readonly opts: ParseOptions) {}

  ctx(recordIndex: number): AdapterContext {
    return {
      opts: this.opts,
      warnings: this.warnings,
      skip: (n = 1) => {
        this.skipped += n;
      },
      emit: (c) => {
        this.conversations.push(c);
      },
      recordIndex,
    };
  }

  private sharedCollector(key: string, make: () => Collector): Collector {
    let c = this.shared.get(key);
    if (!c) {
      c = make();
      this.shared.set(key, c);
    }
    return c;
  }

  newFileCollector<T extends Collector>(c: T): T {
    this.perFile.push(c);
    return c;
  }

  /** Whether a beta provider may be read. Counts what was held back otherwise. */
  allow(provider: Provider): boolean {
    if (!BETA_PROVIDERS.has(provider) || this.opts.enableBeta) return true;
    this.betaBlocked.set(provider, (this.betaBlocked.get(provider) ?? 0) + 1);
    return false;
  }

  route(record: unknown, index: number, file: FileState): boolean {
    const kind = recordKind(record);
    if (kind === 'unknown') return false;
    if (kind === 'takeout-other') {
      this.warnings.add('Google Takeout: left out activity from products other than Gemini');
      return true;
    }
    const provider = providerOfKind(kind);
    if (provider === 'unknown' || !this.allow(provider)) return true;
    this.recognized++;
    this.seenProviders.set(provider, (this.seenProviders.get(provider) ?? 0) + 1);
    const ctx = this.ctx(index);
    switch (kind) {
      case 'chatgpt-conversation':
        this.sharedCollector('chatgpt', chatgptCollector).accept(record, ctx);
        break;
      case 'claude-conversation':
        this.sharedCollector('claude', () => new ClaudeCollector(this.projects)).accept(record, ctx);
        break;
      case 'claude-project':
        readClaudeProject(record, this.projects);
        break;
      case 'claude-code-line':
        this.sharedCollector('claude-code', () => new ClaudeCodeCollector()).accept(record, ctx);
        break;
      case 'codex-line':
        (file.codex ??= this.newFileCollector(new CodexCollector())).accept(record, ctx);
        break;
      case 'gemini-activity':
        this.sharedCollector('gemini', () => new GeminiCollector()).accept(record, ctx);
        break;
      case 'perplexity-thread':
        this.sharedCollector('perplexity', () => new PerplexityCollector()).accept(record, ctx);
        break;
      case 'generic-conversation':
      case 'generic-message':
        (file.generic ??= this.newFileCollector(new GenericCollector(file.key))).accept(record, ctx);
        break;
    }
    return true;
  }

  finish(): void {
    const ctx = this.ctx(0);
    for (const c of this.perFile) c.finish?.(ctx);
    for (const c of this.shared.values()) c.finish?.(ctx);
  }
}

interface FileState {
  key: string;
  codex?: CodexCollector;
  generic?: GenericCollector;
}

/** Reads one file or zip entry: sniffs its format, then streams records to the session. */
class EntrySink {
  private head: Uint8Array[] = [];
  private headLength = 0;
  private mode: 'sniff' | 'array' | 'object' | 'jsonl' | 'text' | 'skip' = 'sniff';
  private splitter?: JsonArraySplitter;
  private lines?: LineSplitter;
  private whole: Uint8Array[] = [];
  private index = 0;
  private unknownRecords = 0;
  private knownRecords = 0;
  private readonly file: FileState;

  constructor(
    private readonly session: Session,
    private readonly name: string,
  ) {
    this.file = { key: name.replace(/^.*\//, '').replace(/\.[^.]+$/, '') || 'file' };
  }

  push(chunk: Uint8Array): void {
    if (this.mode === 'skip') return;
    if (this.mode === 'sniff') {
      this.head.push(chunk.slice());
      this.headLength += chunk.length;
      if (this.headLength >= SNIFF_BYTES) this.decide();
      return;
    }
    this.feed(chunk);
  }

  end(): void {
    if (this.mode === 'sniff') this.decide();
    try {
      if (this.mode === 'array') this.splitter!.end();
      else if (this.mode === 'jsonl') this.lines!.end();
      else if (this.mode === 'object') this.finishObject();
      else if (this.mode === 'text') this.finishText();
    } catch (e) {
      this.session.warnings.add(`${this.name}: the file ended early or is damaged (${(e as Error).message}). Re-download the export and try again`);
    }
    if (this.mode !== 'skip' && this.knownRecords === 0 && this.mode !== 'text') {
      this.session.warnings.add(`${this.name}: no conversations recognized in this file`);
    } else if (this.unknownRecords > 0) {
      this.session.warnings.add(`${this.name}: skipped records in an unrecognized shape`, this.unknownRecords);
    }
  }

  private feed(chunk: Uint8Array): void {
    if (this.mode === 'array') this.splitter!.push(chunk);
    else if (this.mode === 'jsonl') this.lines!.push(chunk);
    else if (this.mode === 'object' || this.mode === 'text') this.whole.push(chunk.slice());
  }

  private decide(): void {
    const head = new Uint8Array(this.headLength);
    let o = 0;
    for (const h of this.head) {
      head.set(h, o);
      o += h.length;
    }
    this.head = [];
    const text = decoder.decode(head.subarray(0, Math.min(head.length, SNIFF_BYTES))).replace(/^﻿/, '');
    const trimmed = text.trimStart();
    if (trimmed.startsWith('[')) {
      this.mode = 'array';
      this.splitter = new JsonArraySplitter((bytes) => this.onRecordBytes(bytes));
    } else if (trimmed.startsWith('{')) {
      const firstLine = trimmed.split('\n', 1)[0]!.trim();
      let jsonl = false;
      if (firstLine !== '{') {
        try {
          JSON.parse(firstLine);
          jsonl = true;
        } catch {
          jsonl = /\n\{"/.test(trimmed);
        }
      }
      if (jsonl) {
        this.mode = 'jsonl';
        this.lines = new LineSplitter((bytes) => this.onRecordBytes(bytes));
      } else this.mode = 'object';
    } else if (trimmed.length > 0 && !text.includes('\u0000')) {
      this.mode = 'text';
    } else {
      this.mode = 'skip';
      this.session.warnings.add(`${this.name}: not a format Umpteenth reads`);
      return;
    }
    this.feed(head);
  }

  private onRecordBytes(bytes: Uint8Array): void {
    let record: unknown;
    try {
      record = JSON.parse(decoder.decode(bytes));
    } catch {
      this.session.skipped++;
      this.session.warnings.add(`${this.name}: skipped lines that are not valid JSON`);
      return;
    }
    this.handle(record);
  }

  private handle(record: unknown): void {
    if (this.session.route(record, this.index++, this.file)) this.knownRecords++;
    else this.unknownRecords++;
  }

  private joined(): string {
    const parts = this.whole;
    this.whole = [];
    let total = 0;
    for (const p of parts) total += p.length;
    const all = new Uint8Array(total);
    let o = 0;
    for (const p of parts) {
      all.set(p, o);
      o += p.length;
    }
    return decoder.decode(all).replace(/^﻿/, '');
  }

  private finishObject(): void {
    const text = this.joined();
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      // Possibly JSONL whose first line was too long to sniff.
      const lines = text.split('\n').filter((l) => l.trim());
      let parsed = 0;
      for (const l of lines) {
        try {
          this.handle(JSON.parse(l));
          parsed++;
        } catch {
          /* counted below */
        }
      }
      if (parsed === 0) throw new Error('not valid JSON');
      return;
    }
    if (recordKind(value) !== 'unknown') {
      this.handle(value);
      return;
    }
    // A wrapper object such as {"conversations": [...]}: read its first array of known records.
    if (isObject(value)) {
      for (const v of Object.values(value)) {
        if (Array.isArray(v) && v.length > 0 && recordKind(v[0]) !== 'unknown') {
          for (const r of v) this.handle(r);
          return;
        }
      }
    }
    this.unknownRecords++;
  }

  private finishText(): void {
    const text = this.joined();
    const provider = looksLikePerplexity(text) ? 'perplexity' : 'generic';
    // Markdown transcripts are read by default, but by a heuristic, so the report flags them.
    const c = parseMarkdownThread(text, this.file.key, provider);
    if (c) {
      this.session.conversations.push(c);
      this.session.recognized++;
      this.session.usedHeuristic = true;
      this.knownRecords++;
    } else this.session.warnings.add(`${this.name}: a text file without a recognizable conversation`);
  }
}

// Count bytes actually emitted by the inflater, independent of ZIP header sizes.
// Each worker selection shares one budget. Raw JSON still streams without this cap.
const ZIP_LIMIT = 192 * 1024 * 1024;
const ZIP_STEP = 16 * 1024;
export class ZipBudget {
  private remaining = ZIP_LIMIT;

  get exceeded() {
    return this.remaining < 0;
  }

  consume(bytes: number) {
    this.remaining -= bytes;
    if (this.exceeded) throw new Error('ZIP data exceeds 192 MiB after decompression. Choose fewer files or use the unzipped conversations.json.');
  }
}

/**
 * Parses an export: a zip, a JSON or JSONL file, or a Markdown thread.
 * Never throws on unknown or damaged input. Problems come back as warnings.
 */
export async function parseExport(input: ParseInput, opts: ParseOptions = {}): Promise<ParseResult> {
  return parseWithBudget(input, opts, new ZipBudget());
}

export async function parseWithBudget(input: ParseInput, opts: ParseOptions, budget: ZipBudget): Promise<ParseResult> {
  const session = new Session(opts);
  const every = opts.progressEvery ?? 1 << 20;
  let source;
  try {
    source = toChunkSource(input, opts.totalBytes);
  } catch (e) {
    return emptyResult([(e as Error).message]);
  }
  const totalBytes = opts.totalBytes ?? source.totalBytes;
  let bytesRead = 0;
  let lastReport = 0;
  let entryName = opts.fileName ?? 'file';
  const report = (phase: 'reading' | 'done') =>
    opts.onProgress?.({ bytesRead, ...(totalBytes === undefined ? {} : { totalBytes }), conversations: session.conversations.length, entry: entryName, phase });

  let zip: Unzip | undefined;
  let sink: EntrySink | undefined;
  try {
    for await (const chunk of source.chunks) {
      if (!zip && !sink) {
        if (isZip(chunk)) {
          zip = new Unzip((file) => {
            if (file.name.endsWith('/') || SKIP_ENTRY.test(file.name) || !READ_ENTRY.test(file.name)) return;
            const entry = new EntrySink(session, file.name);
            entryName = file.name;
            file.ondata = (err, data, final) => {
              if (err) {
                // fflate catches exceptions from a deflated entry's callback and
                // calls it again with the error. Abort the archive on overflow.
                if (budget.exceeded) throw err;
                session.warnings.add(`${file.name}: could not be decompressed (${err.message})`);
                return;
              }
              budget.consume(data.byteLength);
              if (data.length > 0) entry.push(data);
              if (final) entry.end();
            };
            file.start();
          });
          zip.register(UnzipInflate);
        } else sink = new EntrySink(session, entryName);
      }
      if (zip) {
        // Limit how much highly compressible data can inflate between checks.
        for (let i = 0; i < chunk.length; i += ZIP_STEP) zip.push(chunk.subarray(i, i + ZIP_STEP), false);
      } else sink!.push(chunk);
      bytesRead += chunk.length;
      if (bytesRead - lastReport >= every) {
        lastReport = bytesRead;
        report('reading');
      }
    }
    if (zip) zip.push(new Uint8Array(0), true);
    else sink?.end();
  } catch (e) {
    if (budget.exceeded) {
      session.conversations.length = 0;
      report('done');
      return emptyResult([(e as Error).message]);
    }
    session.warnings.add(`The file could not be read completely (${(e as Error).message}). Results include what was read before the error`);
  }
  session.finish();
  report('done');
  return buildResult(session);
}

function emptyResult(warnings: string[]): ParseResult {
  return { provider: 'unknown', conversations: [], warnings, stats: computeStats([], 0) };
}

function buildResult(session: Session): ParseResult {
  const counts = new Map<string, number>();
  for (const c of session.conversations) counts.set(c.provider, (counts.get(c.provider) ?? 0) + 1);
  let provider: Provider | 'unknown' =
    [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? [...session.seenProviders].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'unknown';
  const warnings = session.warnings.list();
  for (const [p, n] of session.betaBlocked) {
    if (provider === 'unknown') provider = p;
    warnings.push(
      `This includes ${providerLabel(p)} data (${n} ${n === 1 ? 'record' : 'records'}). Support for ${providerLabel(p)} is in beta, so it was not read. Turn on beta formats in Settings to include it`,
    );
  }
  if (provider === 'unknown') {
    warnings.push('Umpteenth could not recognize this file. It reads ChatGPT and Claude export zips, conversations.json, and JSONL with role and content fields');
  }
  const result: ParseResult = {
    provider,
    conversations: session.conversations,
    warnings,
    stats: computeStats(session.conversations, session.skipped),
  };
  if (session.usedHeuristic || session.conversations.some((c) => BETA_PROVIDERS.has(c.provider))) result.beta = true;
  return result;
}

/**
 * Merges several parse results into one timeline. Conversations with the same provider and ID
 * are deduplicated, keeping the most recently updated copy.
 */
export function mergeResults(results: ParseResult[]): ParseResult {
  const byKey = new Map<string, NormalizedConversation>();
  let skipped = 0;
  const warnings: string[] = [];
  for (const r of results) {
    skipped += r.stats.skipped;
    warnings.push(...r.warnings);
    for (const c of r.conversations) {
      const key = `${c.provider}:${c.id}`;
      const prev = byKey.get(key);
      if (!prev || (c.updatedAt ?? '') > (prev.updatedAt ?? '')) byKey.set(key, c);
    }
  }
  const conversations = [...byKey.values()].sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
  const providers = new Set(conversations.map((c) => c.provider));
  return {
    provider: providers.size === 1 ? [...providers][0]! : providers.size === 0 ? 'unknown' : 'mixed',
    conversations,
    warnings: [...new Set(warnings)],
    stats: computeStats(conversations, skipped),
    ...(results.some((r) => r.beta) ? { beta: true } : {}),
  };
}
