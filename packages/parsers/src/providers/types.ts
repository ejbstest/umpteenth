import type { NormalizedConversation, ParseOptions, Provider } from '../types';
import type { WarningCounter } from '../util';

export interface AdapterContext {
  opts: ParseOptions;
  warnings: WarningCounter;
  /** Count of messages that could not be read. */
  skip(n?: number): void;
  emit(c: NormalizedConversation): void;
  /** Index of this record in its file, for fallback IDs. */
  recordIndex: number;
}

/** Receives records (array elements or JSONL lines) one at a time. */
export interface Collector {
  provider: Provider;
  accept(record: unknown, ctx: AdapterContext): void;
  /** Called once after the last record, for adapters that group records. */
  finish?(ctx: AdapterContext): void;
}
