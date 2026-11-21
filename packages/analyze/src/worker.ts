/**
 * The audit worker. Load it with
 *   new Worker(new URL('@umpteenth/analyze/worker', import.meta.url), { type: 'module' })
 * and wrap it with Comlink: `wrap<AuditApi>(worker)`.
 */
import { expose } from 'comlink';
import { createAuditApi } from './worker-api';

expose(createAuditApi());
