export type KnownProvider =
  | 'chatgpt'
  | 'claude'
  | 'claude-code'
  | 'codex'
  | 'gemini'
  | 'perplexity'
  | 'generic';

// Spec 01 allows any string so community adapters can add providers.
export type Provider = KnownProvider | (string & {});

export type Role = 'user' | 'assistant' | 'system' | 'tool';

export type Block =
  | { type: 'text'; text: string }
  | { type: 'code'; language?: string; code: string }
  | { type: 'tool_call'; name: string; input: unknown; id?: string }
  | { type: 'tool_result'; forId?: string; output: string }
  | { type: 'citation'; url: string; title?: string }
  | { type: 'image_ref'; name?: string; mime?: string }
  | { type: 'file_ref'; name: string; mime?: string }
  | { type: 'thinking'; text: string };

export interface NormalizedMessage {
  id: string;
  role: Role;
  blocks: Block[];
  /** Joined text and code blocks. Thinking is never included. */
  text: string;
  createdAt?: string;
  model?: string;
  index: number;
  parentId?: string;
  /** 0 for the active branch. Higher numbers are alternate branches (only with `allBranches`). */
  branch?: number;
}

export interface NormalizedConversation {
  provider: Provider;
  id: string;
  title: string;
  project?: string;
  createdAt?: string;
  updatedAt?: string;
  messages: NormalizedMessage[];
  /** Number of leaf paths in the conversation tree. 1 means no branching. */
  branches?: number;
  /** User messages that were edited and resent (sibling user turns). */
  edits?: number;
  /** Assistant replies that were regenerated (sibling assistant turns). */
  regenerations?: number;
  entities?: { urls: string[]; files: string[]; languages: string[] };
  warnings: string[];
}

export interface ParseStats {
  conversations: number;
  messages: number;
  skipped: number;
  byMonth: Record<string, number>;
}

export interface ParseResult {
  provider: Provider | 'unknown';
  conversations: NormalizedConversation[];
  warnings: string[];
  stats: ParseStats;
  /** True when the result came from an adapter whose format is not yet verified. */
  beta?: boolean;
}

export interface ParseProgress {
  /** Bytes read so far from the input. */
  bytesRead: number;
  /** Total input size in bytes, when known. */
  totalBytes?: number;
  conversations: number;
  /** Name of the file or zip entry being read. */
  entry?: string;
  phase: 'reading' | 'done';
}

export interface ParseOptions {
  /** Keep every branch, not just the active one. Alternate-branch messages get `branch > 0`. */
  allBranches?: boolean;
  /** Keep `thinking` blocks. They are dropped by default. */
  includeThinking?: boolean;
  /** Read formats that are not yet verified against official docs or real files. */
  enableBeta?: boolean;
  /** File name, used only to pick a reader for formats that cannot be told apart by content alone. */
  fileName?: string;
  /** Total size in bytes, for progress when the input is a stream. */
  totalBytes?: number;
  onProgress?: (p: ParseProgress) => void;
  /** Minimum bytes between progress callbacks. Defaults to 1 MiB. */
  progressEvery?: number;
}

export type ParseInput = Uint8Array | ArrayBuffer | string | Blob | ReadableStream<Uint8Array>;

/** Formats not yet checked against a real file. Claude Code and Codex were checked on 2026-11-21. */
export const BETA_PROVIDERS: ReadonlySet<string> = new Set(['gemini', 'perplexity']);
