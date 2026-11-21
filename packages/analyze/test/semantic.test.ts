/**
 * The semantic pipeline with a deterministic stand-in embedder, so the logic is tested in Node
 * without downloading a model. Real-model behavior is covered by semantic.browser.test.ts.
 */
import { compileRules, corePack, detectConversation, validateRulePack } from '@afterword/detect';
import type { NormalizedConversation, NormalizedMessage } from '@afterword/parsers';
import { describe, expect, it } from 'vitest';
import { customPack, decodeCentroid, encodeCentroid, MemoryEmbeddingCache, promoteCluster, semanticCandidates, semanticPass, type Embedder } from '../src/semantic';
import { EMBEDDING_MODELS } from '../src/semantic/models';

// Concepts the fake embedder knows. Each text points mostly at its concept's axis.
const CONCEPTS: [RegExp, number][] = [
  [/metric|celsius|kilomet|kilos|grams|litres|metres|euros|british|24-hour/i, 0],
  [/my voice|sound like me|my tone|like me/i, 1],
  [/shorter|too long|concise|half/i, 2],
  [/you decide|your call|pick one|whatever/i, 3],
  [/translate|spanish|french/i, 4],
];
const DIMS = 8;

function fakeEmbed(text: string): Float32Array {
  const v = new Float32Array(DIMS);
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  for (let i = 0; i < DIMS; i++) v[i] = (((h >>> (i * 3)) & 7) / 7) * 0.08;
  const hit = CONCEPTS.find(([re]) => re.test(text));
  v[hit ? hit[1] : 7] = 1;
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
}

function fakeEmbedder(calls: { n: number }): Embedder {
  return {
    model: { ...EMBEDDING_MODELS['minilm-l6-v2'], dims: DIMS, typeThreshold: 0.9 },
    device: 'wasm',
    embed: async (texts) => {
      calls.n += texts.length;
      return texts.map(fakeEmbed);
    },
    dispose: async () => {},
  };
}

let seq = 0;
const msg = (role: NormalizedMessage['role'], text: string): NormalizedMessage => ({ id: `m${seq++}`, role, blocks: [{ type: 'text', text }], text, index: 0 });
function conv(follow: string, assistant = 'Here is the draft.'): NormalizedConversation {
  const messages = [msg('user', 'Plan the trip to Porto.'), msg('assistant', assistant), msg('user', follow), msg('assistant', 'Done.'), msg('user', 'Thanks, that works.')];
  messages.forEach((m, i) => (m.index = i));
  return { provider: 'generic', id: `c${seq++}`, title: 'trip', messages, warnings: [], createdAt: '2026-05-01T10:00:00.000Z' };
}

const UNITS = ['Use metric please.', 'Celsius, not Fahrenheit.', 'Kilometres, not miles.', 'Prices in euros.', 'British spelling please.', 'Show weights in kilos.', 'Use 24-hour time.', 'Grams and litres please.'];
const TRANSLATE = ['Now translate it to Spanish.', 'Translate this into French.', 'Spanish version too.', 'Translate the intro to Spanish.', 'And in French please.', 'Translate the summary to French.'];

function corpus() {
  return [...UNITS.map((t) => conv(t)), ...TRANSLATE.map((t) => conv(t)), conv('You decide.', 'Short title or long one?'), conv('Your call.', 'Here is the draft.')];
}

describe('semantic pipeline (stand-in embedder)', () => {
  it('considers only follow-ups, never first turns, assistant text or plain thanks', () => {
    const cands = semanticCandidates(corpus());
    const texts = cands.map((c) => c.text);
    expect(texts).not.toContain('Plan the trip to Porto.');
    expect(texts).not.toContain('Thanks, that works.');
    expect(texts).not.toContain('Here is the draft.');
    expect(texts).toContain('Use metric please.');
  });

  it('clusters, labels and flags the group the rules miss', async () => {
    const convs = corpus();
    const rules = compileRules([corePack]);
    const hits = convs.flatMap((c) => detectConversation(c, rules));
    const res = await semanticPass(convs, hits, [corePack], { embedder: fakeEmbedder({ n: 0 }), minClusterSize: 4 });
    const units = res.clusters.find((c) => c.members.some((m) => convs.find((x) => x.id === m.conversationId)!.messages[2]!.text === 'Use metric please.'))!;
    expect(units.size).toBe(UNITS.length);
    expect(units.novel).toBe(true);
    expect(units.ruleCoverage).toBe(0);
    expect(units.examples.length).toBeGreaterThan(0);
    expect(units.label).toBeTruthy();
    for (const e of units.examples) expect(UNITS).toContain(e.text);
  });

  it('matches by meaning only above the threshold, after a question for over-asking, and never twice', async () => {
    const convs = [conv('Pick one, whatever.', 'Short or long?'), conv('Pick one, whatever.', 'Here it is.'), conv('Make it sound like me.')];
    const rules = compileRules([corePack]);
    const hits = convs.flatMap((c) => detectConversation(c, rules));
    const res = await semanticPass(convs, hits, [corePack], { embedder: fakeEmbedder({ n: 0 }), minClusterSize: 50 });
    // The first is after a question, but rules already count it; the second has no question.
    expect(res.typeHits.filter((h) => h.type === 'over_asking')).toEqual([]);
    expect(hits.filter((h) => h.type === 'over_asking').map((h) => h.conversationId)).toEqual([convs[0]!.id]);
    // "Make it sound like me." is already a rule hit, so meaning adds nothing.
    expect(res.typeHits.filter((h) => h.type === 'voice')).toEqual([]);
  });

  it('reuses the embedding cache', async () => {
    const calls = { n: 0 };
    const cache = new MemoryEmbeddingCache();
    const convs = corpus();
    await semanticPass(convs, [], [corePack], { embedder: fakeEmbedder(calls), cache, minClusterSize: 4 });
    const first = calls.n;
    const again = await semanticPass(convs, [], [corePack], { embedder: fakeEmbedder(calls), cache, minClusterSize: 4 });
    expect(calls.n).toBe(first);
    expect(again.embedded).toBe(0);
    expect(cache.size).toBeGreaterThan(10);
  });

  it('promotes a cluster to a valid custom type that matches by phrase and by meaning', async () => {
    const convs = corpus();
    const res = await semanticPass(convs, [], [corePack], { embedder: fakeEmbedder({ n: 0 }), minClusterSize: 4 });
    const units = res.clusters.find((c) => c.size === UNITS.length)!;
    const type = promoteCluster(units, 'Units and locale', 'minilm-l6-v2', corePack.types);
    const pack = customPack([type]);
    expect(validateRulePack(pack)).toEqual([]);
    expect(type).toMatchObject({ id: 'custom_units_and_locale', glyph: 'star', family: 'correction' });
    expect(Array.from(decodeCentroid(type.semantic!.centroid)).map((x) => +x.toFixed(4))).toEqual(units.centroid.map((x) => +x.toFixed(4)));
    // A second promotion with the same name gets its own id and the next color.
    const again = promoteCluster(units, 'Units and locale', 'minilm-l6-v2', [...corePack.types, type]);
    expect(again.id).toBe('custom_units_and_locale_2');
    expect(again.color).not.toBe(type.color);
    expect(() => customPack([{ ...type, color: 'red' }])).toThrow(/not valid/);
  });

  it('round-trips centroids through base64', () => {
    const v = [0.25, -0.5, 1, 0.125];
    expect(Array.from(decodeCentroid(encodeCentroid(v)))).toEqual(v);
  });
});
