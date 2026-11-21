import type { AuditReport, SemanticProgress } from '@afterword/analyze';
import type { SemanticCluster } from '@afterword/analyze/semantic';
import type { Fixes, PastPrompt } from '@afterword/fixes';
import type { FileProgress, ParseSummary } from '@afterword/parsers';
import { proxy } from 'comlink';
import { create } from 'zustand';
import { demoFixes, demoPrompts, demoReport } from '../lib/demo';
import { auditWorker, ORT_PATHS, stopWorker } from '../lib/worker';
import { saveAudit } from './audits';
import { useSettings } from './settings';

export type Phase = 'idle' | 'parsing' | 'summary' | 'analyzing' | 'ready' | 'error';

export interface Filters {
  from?: string;
  to?: string;
  providers: string[];
  projects: string[];
}

interface AuditStore {
  phase: Phase;
  fileNames: string[];
  progress?: FileProgress;
  summary?: ParseSummary;
  report?: AuditReport;
  fixes?: Fixes;
  error?: string;
  /** The sample report from synthetic data. */
  demo: boolean;
  /** Hide the "sample report" notice (reference comparison only). */
  quietDemo: boolean;
  /** True once, right after an audit runs, so the Signature draws in. */
  drawSignature: boolean;
  analyzeStep?: { done: number; total: number };
  filters: Filters;
  semantic: { status: 'idle' | 'running' | 'done' | 'error'; progress?: SemanticProgress; clusters?: SemanticCluster[]; error?: string; device?: string };
  runSemantic(): Promise<void>;
  promote(clusterId: number, name: string): Promise<void>;
  parse(files: File[]): Promise<void>;
  setFilters(f: Partial<Filters>): void;
  analyze(): Promise<void>;
  refreshFixes(): Promise<void>;
  /** Your opening requests from conversations with follow-ups, for before and after. */
  prompts(): Promise<PastPrompt[]>;
  setReport(report: AuditReport): Promise<void>;
  loadDemo(quiet?: boolean): void;
  signatureDrawn(): void;
  reset(): void;
}

const ACCEPT = /\.(zip|json|jsonl|ndjson|md|markdown|txt)$/i;

export const useAudit = create<AuditStore>((set, get) => ({
  phase: 'idle',
  fileNames: [],
  demo: false,
  quietDemo: false,
  drawSignature: false,
  filters: { providers: [], projects: [] },
  semantic: { status: 'idle' },

  async runSemantic() {
    const { semantic: settings, offline } = useSettings.getState();
    if (offline) {
      set({ semantic: { status: 'error', error: 'Offline mode is on, so the model cannot be downloaded. Turn offline mode off on the Privacy page, or run the audit without the semantic pass.' } });
      return;
    }
    set({ semantic: { status: 'running' } });
    try {
      const res = await auditWorker().semantic(
        { model: settings.model, wasmPaths: ORT_PATHS, matchTypes: settings.matchTypes },
        proxy((p: SemanticProgress) => set((s) => ({ semantic: { ...s.semantic, progress: p } }))),
      );
      const fixes = await auditWorker().fixes({ chatgptPlan: useSettings.getState().chatgptPlan });
      set({ report: res.report, fixes, semantic: { status: 'done', clusters: res.clusters, device: res.device } });
    } catch (e) {
      const m = (e as Error).message;
      set({
        semantic: {
          status: 'error',
          error: /fetch|network|Failed to load|404|download/i.test(m)
            ? `The model could not be downloaded (${m}). Check your connection and try again, or choose the smaller model in Settings.`
            : `The semantic pass stopped: ${m}. Try the smaller model in Settings.`,
        },
      });
    }
  },

  async promote(clusterId, name) {
    const { report } = await auditWorker().promote(clusterId, name);
    const fixes = await auditWorker().fixes({ chatgptPlan: useSettings.getState().chatgptPlan });
    set((s) => ({ report, fixes, semantic: { ...s.semantic, clusters: s.semantic.clusters?.filter((c) => c.id !== clusterId) } }));
  },

  async parse(files) {
    const usable = files.filter((f) => ACCEPT.test(f.name));
    if (usable.length === 0) {
      set({ phase: 'error', error: `Afterword can't read ${files.length === 1 ? `“${files[0]!.name}”` : 'these files'}. Choose your ChatGPT or Claude export zip, a conversations.json, or a JSONL file.` });
      return;
    }
    set({ phase: 'parsing', fileNames: usable.map((f) => f.name), progress: undefined, error: undefined, summary: undefined, report: undefined, fixes: undefined, demo: false });
    try {
      const worker = auditWorker();
      const summary = await worker.parse(
        usable.map((f) => ({ name: f.name, data: f })),
        { enableBeta: useSettings.getState().enableBeta },
        proxy((p: FileProgress) => set({ progress: p })),
      );
      const names = useSettings.getState().redactNames;
      if (names.length) await worker.redact({ names });
      if (summary.conversations.length === 0) {
        set({
          phase: 'error',
          summary,
          error: summary.provider === 'unknown' ? 'No conversations were found in this file. Check that it is an export from ChatGPT, Claude, Claude Code or Codex, or a JSONL file with role and content.' : 'This export holds no conversations Afterword can read yet. The notes below say why.',
        });
        return;
      }
      set({ phase: 'summary', summary, filters: { providers: [], projects: [] } });
    } catch (e) {
      set({ phase: 'error', error: `The file could not be read: ${(e as Error).message}. Try the export again, or a different file.` });
    }
  },

  setFilters(f) {
    set({ filters: { ...get().filters, ...f } });
  },

  async analyze() {
    const { filters } = get();
    set({ phase: 'analyzing', analyzeStep: undefined });
    try {
      const worker = auditWorker();
      const report = await worker.analyze(
        {
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          ...(filters.from ? { from: filters.from } : {}),
          ...(filters.to ? { to: filters.to } : {}),
          ...(filters.providers.length ? { providers: filters.providers } : {}),
          ...(filters.projects.length ? { projects: filters.projects } : {}),
          compile: { personaNames: [] },
        },
        proxy((done: number, total: number) => set({ analyzeStep: { done, total } })),
      );
      const fixes = await worker.fixes({ chatgptPlan: useSettings.getState().chatgptPlan });
      set({ phase: 'ready', report, fixes, drawSignature: true });
      void saveAudit(report, `${report.totals.conversations.toLocaleString('en-US')} conversations`).catch(() => undefined);
    } catch (e) {
      set({ phase: 'error', error: `The audit stopped: ${(e as Error).message}. Try again; if it keeps happening, try fewer files.` });
    }
  },

  async refreshFixes() {
    if (get().demo) return;
    const fixes = await auditWorker().fixes({ chatgptPlan: useSettings.getState().chatgptPlan });
    set({ fixes });
  },

  async prompts() {
    if (get().demo) return demoPrompts();
    return auditWorker().prompts(6);
  },

  async setReport(report) {
    const fixes = get().demo ? get().fixes : await auditWorker().fixes({ chatgptPlan: useSettings.getState().chatgptPlan });
    set({ report, ...(fixes ? { fixes } : {}) });
  },

  loadDemo(quiet = false) {
    set({ phase: 'ready', report: demoReport(), fixes: demoFixes(), demo: true, quietDemo: quiet, drawSignature: false, summary: undefined, fileNames: [] });
  },

  signatureDrawn() {
    set({ drawSignature: false });
  },

  reset() {
    stopWorker();
    set({ phase: 'idle', fileNames: [], progress: undefined, summary: undefined, report: undefined, fixes: undefined, error: undefined, demo: false, drawSignature: false, filters: { providers: [], projects: [] }, semantic: { status: 'idle' } });
  },
}));
