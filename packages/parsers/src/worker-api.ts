import { mergeResults, parseWithBudget, ZipBudget } from './parse';
import { redact, type RedactOptions, type RedactionReport } from './redact';
import type { NormalizedConversation, ParseOptions, ParseProgress, ParseResult, Provider } from './types';

export interface ConversationSummary {
  id: string;
  provider: Provider;
  title: string;
  project?: string;
  createdAt?: string;
  updatedAt?: string;
  messages: number;
  userMessages: number;
  edits?: number;
  regenerations?: number;
}

/** What crosses back to the page. Full conversations stay in the worker so the main thread never deserializes them all at once. */
export interface ParseSummary extends Omit<ParseResult, 'conversations'> {
  conversations: ConversationSummary[];
  files: { name: string; provider: ParseResult['provider']; conversations: number }[];
}

export interface ParseFile {
  name: string;
  data: Blob | ArrayBuffer | Uint8Array | string;
}

export type WorkerParseOptions = Omit<ParseOptions, 'onProgress' | 'fileName' | 'totalBytes'>;

export interface FileProgress extends ParseProgress {
  file: string;
  fileIndex: number;
  fileCount: number;
}

function summarize(c: NormalizedConversation): ConversationSummary {
  const s: ConversationSummary = {
    id: c.id,
    provider: c.provider,
    title: c.title,
    messages: c.messages.length,
    userMessages: c.messages.filter((m) => m.role === 'user').length,
  };
  if (c.project) s.project = c.project;
  if (c.createdAt) s.createdAt = c.createdAt;
  if (c.updatedAt) s.updatedAt = c.updatedAt;
  if (c.edits) s.edits = c.edits;
  if (c.regenerations) s.regenerations = c.regenerations;
  return s;
}

function sizeOf(d: ParseFile['data']): number | undefined {
  if (typeof d === 'string') return undefined;
  if (d instanceof ArrayBuffer) return d.byteLength;
  if (d instanceof Uint8Array) return d.length;
  return d.size;
}

/** The parser API that runs inside the worker. Also usable directly in Node and tests. */
export function createParserApi() {
  let current: ParseResult | undefined;
  return {
    async parse(files: ParseFile[], opts: WorkerParseOptions = {}, onProgress?: (p: FileProgress) => void): Promise<ParseSummary> {
      const budget = new ZipBudget();
      const results: ParseResult[] = [];
      const fileInfo: ParseSummary['files'] = [];
      for (const [i, f] of files.entries()) {
        const totalBytes = sizeOf(f.data);
        const r = await parseWithBudget(f.data, {
          ...opts,
          fileName: f.name,
          ...(totalBytes === undefined ? {} : { totalBytes }),
          onProgress: onProgress ? (p) => onProgress({ ...p, file: f.name, fileIndex: i, fileCount: files.length }) : undefined,
        }, budget);
        if (budget.exceeded) {
          // Do not publish a partial batch or keep a previous audit accessible.
          current = r;
          return { ...r, conversations: [], files: [] };
        }
        results.push(r);
        fileInfo.push({ name: f.name, provider: r.provider, conversations: r.conversations.length });
      }
      current = results.length === 1 ? results[0]! : mergeResults(results);
      const { conversations, ...rest } = current;
      return { ...rest, conversations: conversations.map(summarize), files: fileInfo };
    },

    async getConversations(offset = 0, limit = 500): Promise<NormalizedConversation[]> {
      return current ? current.conversations.slice(offset, offset + limit) : [];
    },

    async getConversation(id: string): Promise<NormalizedConversation | undefined> {
      return current?.conversations.find((c) => c.id === id);
    },

    /** Redacts the parsed conversations in place, inside the worker. The map never leaves unless asked for. */
    async redact(opts: RedactOptions): Promise<RedactionReport> {
      if (!current) return { total: 0, byType: { email: 0, phone: 0, api_key: 0, card: 0, name: 0 }, distinct: { email: 0, phone: 0, api_key: 0, card: 0, name: 0 }, conversationsAffected: 0, messagesAffected: 0 };
      const { conversations, report } = redact(current.conversations, opts);
      current = { ...current, conversations };
      return report;
    },

    async clear(): Promise<void> {
      current = undefined;
    },
  };
}

export type ParserApi = ReturnType<typeof createParserApi>;
