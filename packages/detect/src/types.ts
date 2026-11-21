export type Glyph = 'circle' | 'square' | 'diamond' | 'triangle' | 'cross' | 'bar' | 'ring' | 'hexagon' | 'pentagon' | 'slash' | 'star';

export interface RuleCondition {
  /** true: only follow-ups (not the first user turn). false: only the first user turn. */
  followUp?: boolean;
  minWords?: number;
  maxWords?: number;
  /** The assistant's previous reply asked a question. */
  afterAssistantQuestion?: boolean;
}

export interface RuleDef {
  id: string;
  /** Whole-word phrases, matched ignoring case and apostrophe style. */
  phrases?: string[];
  /** A JavaScript regular expression, matched ignoring case. */
  regex?: string;
  /** A message matching this is not counted for this rule. */
  exclude?: string;
  when?: RuleCondition;
  comment?: string;
}

export type DetectorDef =
  | { kind: 'repeat'; minSimilarity?: number; minWords?: number; comment?: string }
  | { kind: 'branches'; comment?: string }
  | { kind: 'abandonment'; families?: string[]; maxRepliesAfter?: number; ack?: string; comment?: string };

export interface FrictionTypeDef {
  id: string;
  label: string;
  short: string;
  /** Wording for the share card, after the count: "195 times I re-explained my voice". */
  shareLabel?: string;
  /** Report headline with {count}. */
  headline?: string;
  color: string;
  /** Lightened color for dark surfaces such as the share card. */
  darkColor?: string;
  glyph: Glyph;
  /** Types in the "correction" family can trigger abandonment. */
  family?: string;
  rules: RuleDef[];
  detectors?: DetectorDef[];
  /** Typical phrasings. The semantic pass matches messages that are close in meaning. */
  examples?: string[];
  /** Present on types promoted from a semantic cluster. */
  semantic?: { modelId: string; centroid: string; threshold: number };
}

export interface RulePack {
  id: string;
  version: string;
  description?: string;
  types: FrictionTypeDef[];
  /** Types shown first in the report and on the share card, in order. */
  headlineTypes?: string[];
}

export interface Hit {
  type: string;
  ruleId: string;
  conversationId: string;
  /** Absent for conversation-level hits (regenerations and edits counted from branches). */
  messageId?: string;
  messageIndex?: number;
  /** 0 is the first user turn. */
  userTurn?: number;
  followUp: boolean;
  at?: string;
  /** The span that matched, taken from the user's own message. */
  match?: string;
  /** Where in the thread this happened, from 0 (start) to 1 (end). */
  position: number;
  /** Friction events this hit stands for. 1, except for branch hits. */
  count: number;
}
