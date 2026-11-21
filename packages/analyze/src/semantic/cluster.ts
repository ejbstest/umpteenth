import { contentWords, countWords, scannable, type FrictionTypeDef, type Hit, type RulePack } from '@afterword/detect';
import type { NormalizedConversation } from '@afterword/parsers';
import { snippet, topPhrases } from '../text';
import { embedWithCache, type EmbeddingCache } from './cache';
import type { Embedder } from './embedder';
import { hdbscan } from './hdbscan';

export interface SemanticCandidate {
  conversationId: string;
  messageId: string;
  messageIndex: number;
  userTurn: number;
  position: number;
  /** The user's own words (text blocks, no code). */
  text: string;
  at?: string;
  afterQuestion: boolean;
}

export interface SemanticCluster {
  id: number;
  size: number;
  /** A few distinctive words, comma-separated. */
  label: string;
  terms: string[];
  phrases: { phrase: string; count: number }[];
  members: { conversationId: string; messageId: string }[];
  /** The most typical messages, in the user's own words. */
  examples: { text: string; conversationId: string; messageId: string; at?: string }[];
  /** Share of members that a rule already counts. */
  ruleCoverage: number;
  /** The friction type most members already have, when most are covered. */
  dominantType?: string;
  /** Few members are covered by rules: friction the rules miss. */
  novel: boolean;
  centroid: number[];
  /** Similarity to the centroid that 90% of members reach. Used as the match threshold when promoted. */
  cohesion: number;
}

export interface SemanticResult {
  model: string;
  device: 'webgpu' | 'wasm';
  embedded: number;
  fromCache: number;
  clusters: SemanticCluster[];
  /** Messages the rules missed that are close in meaning to a type's example phrasings. */
  typeHits: Hit[];
}

export interface SemanticOptions {
  embedder: Embedder;
  cache?: EmbeddingCache;
  /** Defaults to about 1 in 150 candidates, at least 5. */
  minClusterSize?: number;
  /** Longest message considered, in words. Friction is short. Defaults to 60. */
  maxWords?: number;
  /** Most messages embedded. Defaults to 6,000, sampled evenly over time. */
  maxMessages?: number;
  /** Similarity margin over the next-best type before a semantic type match counts. */
  margin?: number;
  onProgress?: (p: { phase: 'embed' | 'cluster' | 'match'; done: number; total: number }) => void;
}

function lastAssistantAsked(c: NormalizedConversation, before: number): boolean {
  for (let i = before - 1; i >= 0; i--) {
    const m = c.messages[i]!;
    if (m.role === 'user') return false;
    if (m.role === 'assistant' && m.text.trim()) return m.text.slice(-400).includes('?');
  }
  return false;
}

// Short thank-yous and yes/no replies are not friction, and would otherwise form the biggest clusters.
const ACK = /^(ok(ay)?|yes|yep|yeah|sure|no problem|no worries|thanks?|thank you|thx|ty|perfect|great|awesome|nice|cool|cheers|got it|looks good|lgtm|sounds good|works|that works|love it|exactly|right|correct|continue|go ahead|please continue|the (first|second|third|last) one)\b[^?]*$/i;

export function isAcknowledgement(text: string, words: number): boolean {
  return words <= 6 && ACK.test(text.trim());
}

/** Follow-up messages from the user, short enough to be a request rather than pasted material, minus plain acknowledgements. */
export function semanticCandidates(conversations: NormalizedConversation[], maxWords = 60, max = 6000): SemanticCandidate[] {
  const out: SemanticCandidate[] = [];
  for (const c of conversations) {
    const n = Math.max(1, c.messages.length - 1);
    let turn = 0;
    c.messages.forEach((m, i) => {
      if (m.role !== 'user') return;
      const t = turn++;
      if (t === 0) return;
      const { text, words } = scannable(m);
      if (!text || words < 1 || words > maxWords || isAcknowledgement(text, words)) return;
      const cand: SemanticCandidate = { conversationId: c.id, messageId: m.id, messageIndex: m.index, userTurn: t, position: m.index / n, text, afterQuestion: lastAssistantAsked(c, i) };
      const at = m.createdAt ?? c.createdAt;
      if (at) cand.at = at;
      out.push(cand);
    });
  }
  if (out.length <= max) return out;
  const step = out.length / max;
  return Array.from({ length: max }, (_, i) => out[Math.floor(i * step)]!);
}

function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}

/** Distinctive words of a cluster: frequent in it, rare elsewhere. */
function distinctiveTerms(memberTexts: string[], docFreq: Map<string, number>, totalDocs: number, limit = 4): string[] {
  const tf = new Map<string, number>();
  for (const t of memberTexts) for (const w of new Set(contentWords(t))) tf.set(w, (tf.get(w) ?? 0) + 1);
  return [...tf]
    .filter(([, n]) => n >= Math.max(2, memberTexts.length * 0.15))
    .map(([w, n]) => [w, (n / memberTexts.length) * Math.log(totalDocs / (docFreq.get(w) ?? 1))] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([w]) => w);
}

function typeAllowsCandidate(def: FrictionTypeDef, c: SemanticCandidate): boolean {
  // Over-asking only exists after the assistant asked something.
  if (def.rules.length > 0 && def.rules.every((r) => r.when?.afterAssistantQuestion)) return c.afterQuestion;
  return true;
}

export function decodeCentroid(b64: string): Float32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

export function encodeCentroid(v: ArrayLike<number>): string {
  const bytes = new Uint8Array(Float32Array.from(v).buffer);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/**
 * The opt-in semantic pass: embeds follow-up messages, clusters them, and labels each cluster.
 * Also matches messages the rules missed to friction types by meaning.
 */
export async function semanticPass(conversations: NormalizedConversation[], hits: Hit[], packs: RulePack[], opts: SemanticOptions): Promise<SemanticResult> {
  const { embedder } = opts;
  const candidates = semanticCandidates(conversations, opts.maxWords ?? 60, opts.maxMessages ?? 6000);
  const { vectors, fromCache } = await embedWithCache(embedder, candidates.map((c) => c.text), opts.cache, (done, total) => opts.onProgress?.({ phase: 'embed', done, total }));

  // Clusters.
  const minClusterSize = opts.minClusterSize ?? Math.max(5, Math.round(candidates.length / 150));
  const { labels, probabilities, clusterCount } = hdbscan(vectors, {
    minClusterSize,
    minSamples: Math.max(3, Math.round(minClusterSize / 2)),
    metric: 'cosine',
    onProgress: (phase, done, total) => opts.onProgress?.({ phase: 'cluster', done: phase === 'core' ? done / 2 : total / 2 + done / 2, total }),
  });
  const hitTypesByMessage = new Map<string, Set<string>>();
  for (const h of hits) {
    if (!h.messageId) continue;
    const key = `${h.conversationId}\u0000${h.messageId}`;
    const s = hitTypesByMessage.get(key) ?? new Set();
    s.add(h.type);
    hitTypesByMessage.set(key, s);
  }
  const docFreq = new Map<string, number>();
  for (const c of candidates) for (const w of new Set(contentWords(c.text))) docFreq.set(w, (docFreq.get(w) ?? 0) + 1);

  const clusters: SemanticCluster[] = [];
  for (let k = 0; k < clusterCount; k++) {
    const idx = candidates.map((_, i) => i).filter((i) => labels[i] === k);
    const dims = vectors[idx[0]!]!.length;
    const centroid = new Float32Array(dims);
    for (const i of idx) for (let j = 0; j < dims; j++) centroid[j]! += vectors[i]![j]!;
    const norm = Math.hypot(...centroid) || 1;
    for (let j = 0; j < dims; j++) centroid[j]! /= norm;
    const texts = idx.map((i) => candidates[i]!.text);
    let covered = 0;
    const typeCounts = new Map<string, number>();
    for (const i of idx) {
      const types = hitTypesByMessage.get(`${candidates[i]!.conversationId}\u0000${candidates[i]!.messageId}`);
      if (types?.size) {
        covered++;
        for (const t of types) typeCounts.set(t, (typeCounts.get(t) ?? 0) + 1);
      }
    }
    const terms = distinctiveTerms(texts, docFreq, candidates.length);
    const ruleCoverage = covered / idx.length;
    const best = [...typeCounts].sort((a, b) => b[1] - a[1])[0];
    const seen = new Set<string>();
    const examples = idx
      .sort((a, b) => probabilities[b]! - probabilities[a]! || dot(vectors[b]!, centroid) - dot(vectors[a]!, centroid))
      .filter((i) => {
        const key = candidates[i]!.text.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 5)
      .map((i) => {
        const c = candidates[i]!;
        const e: SemanticCluster['examples'][number] = { text: snippet(c.text, undefined, 160), conversationId: c.conversationId, messageId: c.messageId };
        if (c.at) e.at = c.at;
        return e;
      });
    const sims = idx.map((i) => dot(vectors[i]!, centroid)).sort((a, b) => a - b);
    const cohesion = sims[Math.floor(sims.length * 0.1)] ?? 0;
    const cluster: SemanticCluster = {
      id: k,
      cohesion,
      size: idx.length,
      label: terms.slice(0, 3).join(', ') || examples[0]?.text.slice(0, 40) || `Group ${k + 1}`,
      terms,
      phrases: topPhrases(texts, 5),
      members: idx.map((i) => ({ conversationId: candidates[i]!.conversationId, messageId: candidates[i]!.messageId })),
      examples,
      ruleCoverage,
      novel: ruleCoverage < 0.3,
      centroid: Array.from(centroid),
    };
    if (best && ruleCoverage >= 0.5) cluster.dominantType = best[0];
    clusters.push(cluster);
  }
  clusters.sort((a, b) => Number(b.novel) - Number(a.novel) || b.size - a.size);

  // Type matching by meaning, for messages the rules missed.
  opts.onProgress?.({ phase: 'match', done: 0, total: candidates.length });
  const types = packs.flatMap((p) => p.types);
  const protos: { type: FrictionTypeDef; vectors: Float32Array[]; threshold: number }[] = [];
  for (const t of types) {
    if (t.semantic?.centroid && t.semantic.modelId === embedder.model.id) {
      protos.push({ type: t, vectors: [decodeCentroid(t.semantic.centroid)], threshold: t.semantic.threshold });
    } else if (t.examples?.length) {
      const { vectors: ex } = await embedWithCache(embedder, t.examples, opts.cache);
      protos.push({ type: t, vectors: ex, threshold: embedder.model.typeThreshold });
    }
  }
  const margin = opts.margin ?? 0.03;
  const typeHits: Hit[] = [];
  candidates.forEach((c, i) => {
    const v = vectors[i]!;
    const scores = protos.map((p) => ({ p, s: Math.max(...p.vectors.map((x) => dot(v, x))) })).sort((a, b) => b.s - a.s);
    const top = scores[0];
    if (!top || top.s < top.p.threshold) return;
    if (scores[1] && top.s - scores[1].s < margin) return;
    const already = hitTypesByMessage.get(`${c.conversationId}\u0000${c.messageId}`);
    if (already?.has(top.p.type.id)) return;
    if (!typeAllowsCandidate(top.p.type, c)) return;
    const h: Hit = {
      type: top.p.type.id,
      ruleId: `${top.p.type.id}.semantic`,
      conversationId: c.conversationId,
      messageId: c.messageId,
      messageIndex: c.messageIndex,
      userTurn: c.userTurn,
      followUp: true,
      position: c.position,
      count: 1,
    };
    if (c.at) h.at = c.at;
    typeHits.push(h);
  });
  opts.onProgress?.({ phase: 'match', done: candidates.length, total: candidates.length });

  return { model: embedder.model.id, device: embedder.device, embedded: candidates.length - fromCache, fromCache, clusters, typeHits };
}

export { countWords };
