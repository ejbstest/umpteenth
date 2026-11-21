import type { AuditReport } from '@umpteenth/analyze';
import type { NormalizedConversation } from '@umpteenth/parsers';
import { strToU8, zipSync } from 'fflate';
import { agentRules, renderAgentsMd, renderClaudeMd, type AgentRules } from './agents';
import { batonTemplate, handoffPrompt, renderBaton, type Baton } from './baton';
import { buildInstructions, type InstructionsResult } from './instructions';
import { exportMemory, memoryCandidates, type MemoryCandidate } from './memory';
import { frictionRules } from './rules';
import { replayCheck, type ReplayEstimate } from './replay';
import { draftSkills, type SkillDraft } from './skills';
import type { FixLine } from './types';
import { measureVoice, voiceGuide, type VoiceProfile } from './voice';

export * from './types';
export * from './limits';
export { buildInstructions, countChars, type InstructionsResult } from './instructions';
export { frictionRules, evidenceFor, type RuleContext } from './rules';
export { teamFixes, type TeamFixes } from './team';
export { pastPrompts, type PastPrompt } from './prompts';
export { checksFor, describeReplay, fullyCheckable, orList, replayCheck, type ReplayEstimate } from './replay';
export { agentRules, isCoding, renderAgentsMd, renderClaudeMd, type AgentRules, type RenderOptions } from './agents';
export { exportMemory, memoryCandidates, type MemoryCandidate } from './memory';
export { draftSkills, skillName, skillZip, validateSkill, type SkillDraft } from './skills';
export { AI_WORDS, measureVoice, voiceGuide, type VoiceProfile } from './voice';
export { batonTemplate, handoffPrompt, recurringPeople, recurringProjects, renderBaton, validateBaton, type Baton } from './baton';

export interface FixesOptions {
  chatgptPlan?: 'free' | 'paid';
  minCount?: number;
  minSkillRepeats?: number;
  now?: Date;
}

export interface Fixes {
  rules: FixLine[];
  instructions: { chatgpt: InstructionsResult; claudePreferences: InstructionsResult; claudeProject: InstructionsResult };
  agents: AgentRules;
  claudeMd: string;
  agentsMd: string;
  memory: MemoryCandidate[];
  skills: SkillDraft[];
  voiceProfile: VoiceProfile;
  voice: FixLine[];
  baton: Baton;
  handoffPrompt: string;
  /** The replay check: a heuristic estimate of what each rule might have prevented. */
  replay: ReplayEstimate[];
}

/** Every fix, generated from the audit by templates. Deterministic: the same audit gives the same text. */
export function generateFixes(report: AuditReport, conversations: NormalizedConversation[], opts: FixesOptions = {}): Fixes {
  const voiceProfile = measureVoice(conversations);
  const rules = frictionRules({ report, voice: voiceProfile, ...(opts.minCount !== undefined ? { minCount: opts.minCount } : {}) });
  const voice = voiceGuide(voiceProfile);
  const agents = agentRules(report, conversations);
  const baton = batonTemplate(conversations, rules, voice, opts.now);
  return {
    rules,
    instructions: {
      chatgpt: buildInstructions(rules, 'chatgpt', opts.chatgptPlan ? { chatgptPlan: opts.chatgptPlan } : {}),
      claudePreferences: buildInstructions(rules, 'claude-preferences'),
      claudeProject: buildInstructions(rules, 'claude-project'),
    },
    agents,
    claudeMd: renderClaudeMd(agents),
    agentsMd: renderAgentsMd(agents),
    memory: memoryCandidates(conversations, report.hits),
    skills: draftSkills(conversations, report.hits, opts.minSkillRepeats !== undefined ? { minRepeats: opts.minSkillRepeats } : {}),
    voiceProfile,
    voice,
    baton,
    handoffPrompt: handoffPrompt(baton),
    replay: replayCheck(rules, report.hits, conversations),
  };
}

function withBasis(lines: FixLine[]): string {
  return lines.map((l) => `- ${l.text}\n  <!-- ${l.basis} -->`).join('\n');
}

/** Every fix as a zip of Markdown files and skill folders. Only memory lines you kept are included. */
export function fixesZip(f: Fixes, keptMemoryIds?: Iterable<string>): Uint8Array {
  const files: Record<string, Uint8Array> = {
    'instructions-chatgpt.md': strToU8(`# ChatGPT custom instructions\n\n${f.instructions.chatgpt.text}\n\n<!-- ${f.instructions.chatgpt.chars} of ${f.instructions.chatgpt.info.limit} characters -->\n\n## What each line is based on\n\n${withBasis(f.instructions.chatgpt.lines)}\n`),
    'instructions-claude.md': strToU8(`# Claude profile preferences\n\n${f.instructions.claudePreferences.text}\n\n## What each line is based on\n\n${withBasis(f.instructions.claudePreferences.lines)}\n`),
    'CLAUDE.md': strToU8(f.claudeMd),
    'AGENTS.md': strToU8(f.agentsMd),
    'memory.md': strToU8(`# Memory\n\n${exportMemory(f.memory, keptMemoryIds)}\n`),
    'voice-guide.md': strToU8(`# Voice guide\n\n${withBasis(f.voice)}\n`),
    'handoff.json': strToU8(`${JSON.stringify(f.baton, null, 2)}\n`),
    'handoff.md': strToU8(renderBaton(f.baton)),
    'handoff-prompt.md': strToU8(f.handoffPrompt),
  };
  for (const s of f.skills) files[`skills/${s.name}/SKILL.md`] = strToU8(s.markdown);
  return zipSync(files);
}
