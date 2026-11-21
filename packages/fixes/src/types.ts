/** Where a generated line comes from. Every fix carries one, so the UI can link back to the requests. */
export interface Evidence {
  /** Friction types this line is based on (empty for measurements such as the voice guide). */
  types: string[];
  /** How many requests or measurements it rests on. */
  requests: number;
  followUps: number;
  conversations: number;
  /** Up to ten of the user's own messages behind it. */
  refs: { conversationId: string; messageId: string }[];
  first?: string;
  last?: string;
}

export type Confidence = 'high' | 'medium' | 'low';

export interface FixLine {
  id: string;
  text: string;
  /** "Based on 195 requests, 113 of them follow-ups". */
  basis: string;
  evidence: Evidence;
  confidence: Confidence;
}

export function confidenceOf(requests: number, conversations: number): Confidence {
  if (requests >= 20 && conversations >= 10) return 'high';
  if (requests >= 5 && conversations >= 3) return 'medium';
  return 'low';
}

const NUMBER = new Intl.NumberFormat('en-US');
export const fmt = (n: number) => NUMBER.format(n);
export const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
