/** The semantic pass with all-MiniLM-L6-v2 (about 24 MB). The only test that downloads a model. */
import { defineSemanticTests } from './semantic-suite';

defineSemanticTests('minilm-l6-v2');
