/**
 * The same tests with EmbeddingGemma, the default model. Opt in with AFTERWORD_GEMMA=1, because it
 * downloads about 200 MB.
 */
import { it } from 'vitest';
import { defineSemanticTests } from './semantic-suite';

if (__RUN_GEMMA__) defineSemanticTests('embeddinggemma-300m');
else it.skip('EmbeddingGemma (set AFTERWORD_GEMMA=1 to run)', () => {});
