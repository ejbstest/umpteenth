import { corePack, type FrictionTypeDef, type RulePack } from '@umpteenth/detect';
import { createParserApi, type FileProgress, type ParseFile, type ParseSummary, type RedactOptions, type RedactionReport, type WorkerParseOptions } from '@umpteenth/parsers';
import { analyzeConversations, type AnalyzeOptions } from './report';
import type { AuditReport } from './types';
import type { EmbeddingCache } from './semantic/cache';
import type { Embedder, EmbedderOptions, ModelProgress } from './semantic/embedder';
import type { EmbeddingModelId } from './semantic/models';
import type { SemanticCluster, SemanticResult } from './semantic/cluster';

export type AuditOptions = Omit<AnalyzeOptions, 'packs' | 'onProgress' | 'extraHits' | 'now'> & { customTypes?: FrictionTypeDef[] };

export interface SemanticRunOptions {
  model: EmbeddingModelId;
  device?: EmbedderOptions['device'];
  wasmPaths?: EmbedderOptions['wasmPaths'];
  /** Store embeddings in IndexedDB so the next run is fast. Defaults to true. */
  persist?: boolean;
  minClusterSize?: number;
  /** Add messages matched by meaning to the friction counts. */
  matchTypes?: boolean;
}

export type SemanticProgress = { phase: 'model'; step: ModelProgress['phase']; loaded: number; total: number; file?: string } | { phase: 'embed' | 'cluster' | 'match'; done: number; total: number };

/**
 * Everything that touches conversations, in one worker: parsing, redaction, the rules, and the
 * opt-in semantic pass. The page only receives summaries, reports and clusters.
 */
export function createAuditApi() {
  const parser = createParserApi();
  let customTypes: FrictionTypeDef[] = [];
  let lastOptions: AuditOptions = {};
  let lastReport: AuditReport | undefined;
  let semantic: SemanticResult | undefined;
  let embedder: Embedder | undefined;
  let cache: EmbeddingCache | undefined;

  const packs = (): RulePack[] => (customTypes.length ? [corePack, { id: 'my-rules', version: '1.0.0', types: customTypes }] : [corePack]);
  const all = () => parser.getConversations(0, Number.MAX_SAFE_INTEGER);

  return {
    parse(files: ParseFile[], opts?: WorkerParseOptions, onProgress?: (p: FileProgress) => void): Promise<ParseSummary> {
      semantic = undefined;
      lastReport = undefined;
      return parser.parse(files, opts, onProgress);
    },

    redact(opts: RedactOptions): Promise<RedactionReport> {
      return parser.redact(opts);
    },

    async analyze(opts: AuditOptions = {}, onProgress?: (done: number, total: number) => void): Promise<AuditReport> {
      if (opts.customTypes) customTypes = opts.customTypes;
      lastOptions = opts;
      const { customTypes: _, ...rest } = opts;
      lastReport = analyzeConversations(await all(), {
        ...rest,
        packs: packs(),
        ...(onProgress ? { onProgress } : {}),
        ...(semantic?.typeHits.length ? { extraHits: semantic.typeHits } : {}),
      });
      return lastReport;
    },

    /** The opt-in semantic pass. Loads the model (downloading it the first time), then clusters. */
    async semantic(opts: SemanticRunOptions, onProgress?: (p: SemanticProgress) => void): Promise<{ clusters: SemanticCluster[]; report: AuditReport; model: string; device: string; embedded: number; fromCache: number }> {
      const { createEmbedder } = await import('./semantic/embedder');
      const { semanticPass } = await import('./semantic/cluster');
      if (!embedder || embedder.model.id !== opts.model) {
        await embedder?.dispose();
        embedder = await createEmbedder(opts.model, {
          ...(opts.device ? { device: opts.device } : {}),
          ...(opts.wasmPaths ? { wasmPaths: opts.wasmPaths } : {}),
          ...(onProgress ? { onProgress: (p: ModelProgress) => onProgress({ phase: 'model', step: p.phase, loaded: p.loaded, total: p.total, ...(p.file ? { file: p.file } : {}) }) } : {}),
        });
      }
      if (opts.persist !== false && !cache) {
        const { IdbEmbeddingCache } = await import('./semantic/cache');
        cache = await IdbEmbeddingCache.open();
      }
      const conversations = await all();
      const rulesReport = analyzeConversations(conversations, { ...lastOptions, packs: packs() });
      const result = await semanticPass(conversations, rulesReport.hits, packs(), {
        embedder,
        ...(cache ? { cache } : {}),
        ...(opts.minClusterSize ? { minClusterSize: opts.minClusterSize } : {}),
        ...(onProgress ? { onProgress } : {}),
      });
      semantic = opts.matchTypes ? result : { ...result, typeHits: [] };
      lastReport = analyzeConversations(conversations, { ...lastOptions, packs: packs(), ...(semantic.typeHits.length ? { extraHits: semantic.typeHits } : {}) });
      return { clusters: result.clusters, report: lastReport, model: result.model, device: result.device, embedded: result.embedded, fromCache: result.fromCache };
    },

    /** Names a cluster as your own friction type and re-runs the audit with it. */
    async promote(clusterId: number, name: string): Promise<{ type: FrictionTypeDef; report: AuditReport }> {
      if (!semantic || !embedder) throw new Error('Run the semantic pass first, then name a group.');
      const cluster = semantic.clusters.find((c) => c.id === clusterId);
      if (!cluster) throw new Error('That group is no longer in the results. Run the semantic pass again.');
      const { promoteCluster } = await import('./semantic/promote');
      const type = promoteCluster(cluster, name, embedder.model.id, [...corePack.types, ...customTypes]);
      customTypes = [...customTypes, type];
      const report = await this.analyze({ ...lastOptions, customTypes });
      return { type, report };
    },

    async report(): Promise<AuditReport | undefined> {
      return lastReport;
    },

    /** All parsed conversations. For use inside the worker only: over Comlink this would copy them all. */
    conversations(): Promise<import('@umpteenth/parsers').NormalizedConversation[]> {
      return all();
    },

    async clear(): Promise<void> {
      await parser.clear();
      await cache?.clear();
      await embedder?.dispose();
      embedder = undefined;
      semantic = undefined;
      lastReport = undefined;
      customTypes = [];
    },
  };
}

export type AuditApi = ReturnType<typeof createAuditApi>;
