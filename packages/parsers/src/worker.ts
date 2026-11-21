/**
 * Web Worker entry. Load it with:
 *   new Worker(new URL('@umpteenth/parsers/worker', import.meta.url), { type: 'module' })
 * and wrap it with Comlink: `wrap<ParserApi>(worker)`.
 */
import { expose } from 'comlink';
import { createParserApi } from './worker-api';

expose(createParserApi());
