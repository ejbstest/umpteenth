import core from '../rules/core.v1.json';
import type { RulePack } from './types';

export type { DetectorDef, FrictionTypeDef, Glyph, Hit, RuleCondition, RuleDef, RulePack } from './types';
export { compileRules, detectAll, detectConversation, phraseRegex, type CompiledRules, type CompiledType, type CompileOptions } from './engine';
export { validateRulePack } from './validate';
export { contentWords, countWords, jaccard, scannable, STOPWORDS } from './text';

/** The built-in rule pack. */
export const corePack = core as RulePack;
