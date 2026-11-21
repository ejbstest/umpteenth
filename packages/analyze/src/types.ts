import type { Glyph, Hit } from '@umpteenth/detect';
import type { Provider } from '@umpteenth/parsers';

/** A quote of the user's own words, with where it came from. Never assistant text. */
export interface Example {
  text: string;
  messageId: string;
  conversationId: string;
  title: string;
  project?: string;
  at?: string;
  provider: Provider;
  /** The phrase that matched, inside `text`. */
  match?: string;
}

export interface Trend {
  direction: 'rising' | 'falling' | 'peaked' | 'steady' | 'none';
  /** Plain-language summary, such as "Peaked in April, falling since". */
  text: string;
  peakMonth?: string;
  sinceMonth?: string;
}

export interface FrictionSummary {
  id: string;
  label: string;
  short: string;
  shareLabel?: string;
  headline?: string;
  color: string;
  darkColor?: string;
  glyph: Glyph;
  /** Friction events. Usually one per message; branch hits count each regeneration or edit. */
  count: number;
  /** User messages with this friction. */
  messages: number;
  conversations: number;
  /** Events that happened after the first user turn. */
  followUps: number;
  /** Estimated extra turns (one request and one reply each). A heuristic. */
  extraTurns: number;
  /** YYYY-MM → events, for every month in the audit range. */
  perMonth: Record<string, number>;
  perConversation: Record<string, number>;
  topPhrases: { phrase: string; count: number }[];
  examples: Example[];
  trend: Trend;
}

export interface TimelineTick {
  id: string;
  at?: string;
  provider: Provider;
  messages: number;
  userMessages: number;
  /** Title from the export. Shown on focus in the report; never put on the share card. */
  title: string;
  project?: string;
  friction: { type: string; position: number; count: number }[];
}

export interface UsageProfile {
  conversations: number;
  messages: number;
  userMessages: number;
  timeZone: string;
  busiestMonth?: { month: string; conversations: number };
  longestThread?: { id: string; title: string; messages: number; at?: string };
  medianThreadLength: number;
  /** One row per month: conversations by provider. */
  providerMix: { month: string; counts: Record<string, number> }[];
  /** User messages by local hour, 0–23. */
  hourOfDay: number[];
  /** User messages by local weekday, Monday first. */
  dayOfWeek: number[];
  categories: { id: string; label: string; conversations: number }[];
  mostReasked?: { text: string; count: number; first?: string; last?: string; conversationIds: string[] };
}

export interface AuditReport {
  version: 1;
  createdAt: string;
  rulePacks: { id: string; version: string }[];
  range: { from?: string; to?: string; months: string[] };
  totals: { conversations: number; messages: number; userMessages: number; providers: Record<string, number> };
  headlineTypes: string[];
  /** Every friction type, headline types first in their set order, then the rest by count. */
  types: FrictionSummary[];
  /** One tick per dated conversation, in time order. */
  timeline: TimelineTick[];
  usage: UsageProfile;
  hits: Hit[];
  warnings: string[];
}
