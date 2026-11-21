/**
 * Shared semantic-pass tests. M2 acceptance (P1): the semantic pass finds a seeded "hidden" cluster that the rules miss.
 * Runs in Chromium with the real all-MiniLM-L6-v2 model (about 24 MB, downloaded once from the
 * Hugging Face Hub). The ONNX runtime WASM is served locally. This is the only test that uses the network.
 */
import { DEV_SET, HELD_OUT, HIDDEN_UNITS } from '@afterword/fixtures';
import { compileRules, corePack, detectConversation } from '@afterword/detect';
import type { NormalizedConversation } from '@afterword/parsers';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyzeConversations } from '../src';
import { createEmbedder, customPack, embedWithCache, IdbEmbeddingCache, promoteCluster, semanticPass, type Embedder, type SemanticResult } from '../src/semantic';
import { seededConversations } from './seeded';


/** Conversations whose last message is each held-out phrase, so they go through the same pipeline. */
function phraseConversations(set: Record<string, string[]>, tag: string): { convs: NormalizedConversation[]; truth: Map<string, string> } {
  const convs: NormalizedConversation[] = [];
  const truth = new Map<string, string>();
  for (const [type, phrases] of Object.entries(set)) {
    phrases.forEach((p, i) => {
      const id = `${tag}-${type}-${i}`;
      const assistant = type === 'over_asking' ? 'Here are two options. Which one do you want?' : 'Here is the draft.';
      convs.push({
        provider: 'generic',
        id,
        title: id,
        warnings: [],
        createdAt: '2026-11-15T10:00:00.000Z',
        messages: [
          { id: `${id}-u0`, role: 'user', blocks: [{ type: 'text', text: 'Draft the update.' }], text: 'Draft the update.', index: 0 },
          { id: `${id}-a0`, role: 'assistant', blocks: [{ type: 'text', text: assistant }], text: assistant, index: 1 },
          { id: `${id}-u1`, role: 'user', blocks: [{ type: 'text', text: p }], text: p, index: 2 },
        ],
      });
      truth.set(`${id}-u1`, type);
    });
  }
  return { convs, truth };
}

export function defineSemanticTests(MODEL: 'minilm-l6-v2' | 'embeddinggemma-300m'): void {
  describe(MODEL, () => {
    let embedder: Embedder;
    let calls = 0;
    let counted: Embedder;
    let conversations: NormalizedConversation[];
    let labels: Record<string, string[]>;
    let cache: IdbEmbeddingCache;
    let first: SemanticResult;

    beforeAll(async () => {
      const s = await seededConversations({ conversations: 400 });
      conversations = s.conversations;
      labels = s.seed.labels;
      embedder = await createEmbedder(MODEL, { wasmPaths: { mjs: `${__ORT_DIST__}ort-wasm-simd-threaded.asyncify.mjs`, wasm: `${__ORT_DIST__}ort-wasm-simd-threaded.asyncify.wasm` } });
      counted = { ...embedder, embed: async (t) => ((calls += t.length), embedder.embed(t)) };
      cache = await IdbEmbeddingCache.open(`afterword-test-embeddings-${MODEL}`);
      await cache.clear();
      const rulesOnly = analyzeConversations(conversations, { timeZone: 'UTC' });
      const t = performance.now();
      first = await semanticPass(conversations, rulesOnly.hits, [corePack], { embedder: counted, cache });
      console.log(`semantic pass (${MODEL}): ${first.embedded} messages embedded on ${first.device} in ${((performance.now() - t) / 1000).toFixed(1)} s, ${first.clusters.length} clusters`);
    });

    it('finds the hidden units-and-locale cluster that the rules miss', () => {
      const hiddenTexts = new Set(HIDDEN_UNITS);
      const hiddenIds = new Set(conversations.flatMap((c) => c.messages.filter((m) => hiddenTexts.has(m.text)).map((m) => m.id)));
      const scored = first.clusters.map((c) => {
        const inHidden = c.members.filter((m) => hiddenIds.has(m.messageId)).length;
        return { c, inHidden, purity: inHidden / c.size, recall: inHidden / hiddenIds.size };
      });
      const best = scored.sort((a, b) => b.inHidden - a.inHidden)[0]!;
      console.log(
        first.clusters
          .slice(0, 12)
          .map((c) => `${c.novel ? 'NEW ' : '    '}${String(c.size).padStart(3)}  coverage ${(c.ruleCoverage * 100).toFixed(0).padStart(3)}%  ${c.dominantType ?? '-'}  "${c.label}"`)
          .join('\n'),
      );
      console.log(`hidden cluster: ${best.inHidden}/${hiddenIds.size} hidden messages, purity ${(best.purity * 100).toFixed(0)}%, label "${best.c.label}"`);
      for (const x of scored.filter((x) => x.inHidden > 0)) console.log(`  contains hidden: ${x.inHidden}/${x.c.size} (purity ${(x.purity * 100).toFixed(0)}%) "${x.c.label}" coverage ${(x.c.ruleCoverage * 100).toFixed(0)}%`);
      // Spec acceptance: at least one seeded friction cluster that the rules missed.
      // The hidden set spans several sub-themes (units, temperature, currency, spelling, dates); sub-themes
      // smaller than the minimum cluster size stay unclustered, so overall coverage is reported, not gated.
      expect(hiddenIds.size).toBeGreaterThanOrEqual(15);
      expect(best.inHidden).toBeGreaterThanOrEqual(5);
      expect(best.purity).toBeGreaterThanOrEqual(0.8);
      expect(best.c.ruleCoverage).toBeLessThanOrEqual(0.1);
      expect(best.c.novel).toBe(true);
    });

    it('reuses cached embeddings from IndexedDB', async () => {
      calls = 0;
      const again = await semanticPass(conversations, [], [corePack], { embedder: counted, cache });
      expect(again.fromCache).toBe(first.embedded + first.fromCache);
      expect(again.embedded).toBe(0);
      expect(calls).toBe(0);
    });

    it('matching by meaning raises held-out recall without hurting seeded precision', async () => {
      const rules = compileRules([corePack]);
      const held = phraseConversations(HELD_OUT, 'held');
      const dev = phraseConversations(DEV_SET, 'dev');
      const all = [...conversations, ...held.convs, ...dev.convs];
      const ruleHits = all.flatMap((c) => detectConversation(c, rules));
      const res = await semanticPass(all, ruleHits, [corePack], { embedder: counted, cache, minClusterSize: 1000 });

      const ruleSet = new Set(ruleHits.map((h) => `${h.type}/${h.messageId}`));
      const semSet = new Set(res.typeHits.map((h) => `${h.type}/${h.messageId}`));
      const recall = (truth: Map<string, string>, withSemantic: boolean) => {
        let hit = 0;
        for (const [id, type] of truth) if (ruleSet.has(`${type}/${id}`) || (withSemantic && semSet.has(`${type}/${id}`))) hit++;
        return hit / truth.size;
      };
      // Seeded precision for semantic matches: every semantic hit on a labeled seeded message must be right.
      let fp = 0;
      let tp = 0;
      const wrong: string[] = [];
      const text = new Map(all.flatMap((c) => c.messages.map((m) => [m.id, m.text] as const)));
      for (const h of res.typeHits) {
        const l = labels[h.messageId!];
        if (!l) continue;
        if (l.includes(h.type)) tp++;
        else {
          fp++;
          wrong.push(`${h.type}: ${JSON.stringify(text.get(h.messageId!))}`);
        }
      }
      const rulesTp = ruleHits.filter((h) => h.messageId && labels[h.messageId]?.includes(h.type)).length;
      const rulesFp = ruleHits.filter((h) => h.messageId && labels[h.messageId] && !labels[h.messageId]!.includes(h.type) && h.type !== 'abandonment').length;
      const combinedPrecision = (rulesTp + tp) / Math.max(1, rulesTp + tp + rulesFp + fp);
      console.log(
        `held-out recall: rules ${(recall(held.truth, false) * 100).toFixed(0)}% → with meaning ${(recall(held.truth, true) * 100).toFixed(0)}%; ` +
          `dev set: ${(recall(dev.truth, false) * 100).toFixed(0)}% → ${(recall(dev.truth, true) * 100).toFixed(0)}%; ` +
          `semantic hits on seeded data ${tp + fp} (${fp} wrong); combined seeded precision ${(combinedPrecision * 100).toFixed(1)}%\n${wrong.slice(0, 15).join('\n')}`,
      );
      expect(recall(held.truth, true)).toBeGreaterThan(recall(held.truth, false));
      expect(combinedPrecision).toBeGreaterThanOrEqual(0.85);
    });

    it('promotes the hidden cluster to a named friction type that you can reuse', async () => {
      const hiddenTexts = new Set(HIDDEN_UNITS);
      const hiddenIds = new Set(conversations.flatMap((c) => c.messages.filter((m) => hiddenTexts.has(m.text)).map((m) => m.id)));
      const cluster = [...first.clusters].sort((a, b) => b.members.filter((m) => hiddenIds.has(m.messageId)).length - a.members.filter((m) => hiddenIds.has(m.messageId)).length)[0]!;
      const type = promoteCluster(cluster, 'Units and locale', embedder.model.id, corePack.types);
      const pack = customPack([type]);
      expect(type.id).toBe('custom_units_and_locale');
      expect(type.semantic!.threshold).toBeGreaterThan(0.4);

      // Rules only: the promoted phrasings count some of the hidden messages, and nothing else.
      const rulesOnly = analyzeConversations(conversations, { timeZone: 'UTC', packs: [corePack, pack] });
      const custom = rulesOnly.hits.filter((h) => h.type === type.id);
      const customOk = custom.filter((h) => hiddenIds.has(h.messageId!)).length;
      // With meaning: the centroid catches the cluster's members.
      const sem = await semanticPass(conversations, rulesOnly.hits, [corePack, pack], { embedder: counted, cache });
      const semCustom = sem.typeHits.filter((h) => h.type === type.id);
      const semOk = semCustom.filter((h) => hiddenIds.has(h.messageId!)).length;
      const members = new Set(cluster.members.map((m) => m.messageId));
      const caught = new Set([...custom, ...semCustom].map((h) => h.messageId));
      console.log(
        `promoted "${type.label}": phrases ${JSON.stringify(type.rules[0]?.phrases)}; rules-only ${customOk}/${custom.length} correct; ` +
          `by meaning ${semOk}/${semCustom.length} correct; cluster members caught ${[...members].filter((m) => caught.has(m)).length}/${members.size}; ` +
          `all hidden caught ${[...hiddenIds].filter((m) => caught.has(m)).length}/${hiddenIds.size}`,
      );
      expect([...members].filter((m) => caught.has(m)).length / members.size).toBeGreaterThanOrEqual(0.8);
      const all = [...custom, ...semCustom];
      expect(all.filter((h) => hiddenIds.has(h.messageId!)).length / all.length).toBeGreaterThanOrEqual(0.8);
    });

    it('threshold sweep (report only)', async () => {
      const held = phraseConversations(HELD_OUT, 'held');
      const all = [...conversations, ...held.convs];
      const { semanticCandidates } = await import('../src/semantic');
      const cands = semanticCandidates(all);
      const { vectors } = await embedWithCache(counted, cands.map((c) => c.text), cache);
      const protos = await Promise.all(corePack.types.filter((t) => t.examples).map(async (t) => ({ id: t.id, v: (await embedWithCache(counted, t.examples!, cache)).vectors })));
      const dot = (a: Float32Array, b: Float32Array) => a.reduce((s, x, i) => s + x * b[i]!, 0);
      const best = cands.map((c, i) => {
        const s = protos.map((p) => ({ id: p.id, s: Math.max(...p.v.map((x) => dot(vectors[i]!, x))) })).sort((a, b) => b.s - a.s);
        return { id: c.messageId, top: s[0]!, margin: s[0]!.s - s[1]!.s };
      });
      const truth = held.truth;
      const lines = [];
      for (const th of [0.55, 0.6, 0.65, 0.7, 0.72, 0.75, 0.8]) {
        let tp = 0;
        let fp = 0;
        let heldHit = 0;
        for (const b of best) {
          if (b.top.s < th || b.margin < 0.03) continue;
          if (truth.has(b.id)) heldHit += truth.get(b.id) === b.top.id ? 1 : 0;
          const l = labels[b.id];
          if (!l) continue;
          if (l.includes(b.top.id)) tp++;
          else fp++;
        }
        lines.push(`threshold ${th}: seeded semantic precision ${((tp / Math.max(1, tp + fp)) * 100).toFixed(0)}% (${tp + fp} hits), held-out matched ${heldHit}/${truth.size}`);
      }
      console.log(lines.join('\n'));
    });

  });
}
