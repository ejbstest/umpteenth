/**
 * A synthetic year of AI conversations with labeled friction, for detector accuracy and the
 * semantic pass. Every user message gets a label (a list of friction type IDs, possibly empty).
 *
 * The phrase banks were written as realistic requests, not copied from the rule pack, and the
 * negatives include near misses on purpose: assistant replies full of trigger words, hidden
 * custom instructions, "No problem, thanks", "Make it longer", first-turn format requests.
 * All content is invented.
 */

export const FRICTION_TYPES = ['voice', 'length', 'handoff', 'tells', 'format', 'correction', 'regeneration', 'invented', 'over_asking', 'abandonment'] as const;
export type FrictionId = (typeof FRICTION_TYPES)[number];
const CORRECTION_FAMILY = new Set<string>(['voice', 'length', 'tells', 'format', 'correction', 'invented']);

const BANK: Record<Exclude<FrictionId, 'abandonment' | 'regeneration'>, string[]> = {
  voice: [
    'Rewrite this in my voice. Less formal.',
    'Try again in the tone of my last email.',
    'This does not sound like me at all.',
    "Doesn't sound like me. I'd never say 'thrilled'.",
    'Write it the way I actually talk, short and plain.',
    'Can you make this sound more like me?',
    'Use my usual tone, the one from the newsletter.',
    'Too formal. Write like me.',
    'Redo it in my own words, not yours.',
    "It reads nothing like me. I don't open with a question.",
    'Match the style of my previous emails I wrote to the board.',
    'In my voice please, first person, no hedging.',
    'The voice is off. I am more direct than this.',
    'Make it sound like I wrote it, not a press release.',
    'Less polished, more how I talk in Slack.',
    'Write as me. Short sentences.',
    'Not my tone at all, try again.',
    'Rewrite in my style: blunt, warm, no adjectives.',
  ],
  length: [
    'Shorter. Half this.',
    'Cut it to three sentences.',
    'Too long, I will not read this.',
    'Can you make it more concise?',
    'Way too long for a Slack message.',
    'Trim it down to five bullets.',
    'tl;dr version please',
    'Shorten this to fit in a text message.',
    'Too wordy. Tighten it.',
    'Get it down to 100 words.',
    'This is a wall of text.',
    'Make it briefer, they only skim.',
    'Condense this, it rambles.',
    'Still too long. Cut it in half again.',
    'Keep it to two lines.',
    'Less verbose please.',
    "Nobody is going to read all this. Shorter.",
    'Just the short version.',
  ],
  handoff: [
    'Write a prompt I can paste into a new chat with all the context.',
    'Summarize where we are so I can continue in Claude Code.',
    'Here is the background again, from the top.',
    'Give me a handoff note for the next session.',
    'I need to start a fresh chat. Write the context I should bring over.',
    'Recap everything so far so I can pick this up in ChatGPT tomorrow.',
    "As I mentioned in another chat, the client is Northwind. Let me catch you up.",
    'Write a summary for a new thread: goals, decisions, what is left.',
    'Make a context dump I can give to Cursor.',
    "Pasting our project details again since you lost them.",
    'Let me bring you up to speed on the redesign.',
    'Capture the state of things so another model can continue.',
    'Write a brief I can paste to Gemini to keep going.',
    'Summarize what we decided so I can carry on in another tool.',
  ],
  tells: [
    'Remove the em dashes and anything that sounds like AI.',
    'Less robotic. Like a person wrote it.',
    'Take out the summary at the end.',
    'This reads like ChatGPT wrote it.',
    'Cut the fluff and the buzzwords.',
    "Stop using 'delve'.",
    'No em dashes please.',
    'It sounds so generated. Make it human.',
    'Drop the hype and the marketing speak.',
    'Too salesy. Plain words.',
    'Remove the closing summary paragraph, nobody needs it.',
    'Get rid of the em-dashes.',
    'Way too cheesy, tone it down so it sounds like a real person wrote it.',
    'Kill the preamble.',
    'Sounds like a bot. Fix it.',
    "Don't use leverage or seamless.",
  ],
  format: [
    'Keep the same format as the last version.',
    'Edit the file I gave you. Do not start a new one.',
    'That should have been a table.',
    'Put it in a table please.',
    'Not a doc, just paste the text here.',
    'As a bulleted list, not paragraphs.',
    'Keep my structure, only fix the wording.',
    'I wanted bullets, not an essay.',
    'Edit it in place, keep the headings.',
    'Use the same structure as the original.',
    'No markdown, plain text only.',
    "Don't create a new canvas, update this one.",
    'Make it into a checklist.',
    'Stick to the existing template.',
    'I asked for a numbered list.',
  ],
  correction: [
    'No, that is the old date. It moved to May 12.',
    "That's wrong, the budget is 18,450 not 14,850.",
    'You forgot the venue line.',
    'I said Tuesday, not Thursday.',
    "Not what I asked for. I need the vendor list.",
    'You missed the second attachment.',
    'Still wrong. The client is Northwind, not Northstar.',
    'Nope, read my message again.',
    'You ignored the word limit.',
    "You keep adding a greeting. I told you not to.",
    'For the third time, the meeting is at 3pm.',
    'You misunderstood. I want the opposite.',
    "That's not right, Dana is the owner, not Priya.",
    'You left out the price column.',
    'No. Use the numbers from the sheet.',
  ],
  invented: [
    "That's not true, there is no such regulation.",
    'Where did you get that number?',
    'You made that up.',
    'Source?',
    'That function does not exist in pandas.',
    'Is that real? I cannot find that study anywhere.',
    'That quote is fabricated.',
    "That link is broken, it's a fake URL.",
    'Does that paper even exist?',
    "You hallucinated the API flag again.",
    "What's your source for that?",
    'There is no such option in the settings.',
  ],
  over_asking: [
    'You decide.',
    'Your call.',
    'Whatever you think is best.',
    'Either is fine.',
    'Up to you, just pick one.',
    'I do not mind, choose.',
    "Doesn't matter, go ahead.",
    'Use your judgment.',
    'Just pick one.',
    'Stop asking and do it.',
  ],
};

const REGENERATE_WORDS = ['Try again.', 'Another version.', 'Give me a different one.', 'Regenerate.', 'Redo it.', 'One more try.'];

// A friction pattern the rules do not cover: units, locale and spelling. The semantic pass should find it.
export const HIDDEN_UNITS = [
  'Use metric, I am in Europe.',
  'Convert those temperatures to Celsius please.',
  'Kilometres, not miles.',
  'Dates should be day-month-year for me.',
  'British spelling please, I am in London.',
  'Give the prices in euros, not dollars.',
  'Use 24-hour time.',
  'Please switch to metric units, kilograms and metres.',
  'Write colour and organise, UK English.',
  'Put the distances in km.',
  'Celsius, not Fahrenheit.',
  'Use European date format, 21/11/2026.',
  'Show weights in kilos.',
  'Convert the recipe to grams and millilitres.',
  'Prices in pounds sterling please.',
  'Use metres instead of feet.',
  'Spell it the British way.',
  'Temperatures in Celsius for the itinerary.',
  'Change the currency to euros.',
  'Day first in dates, like 5 March.',
  'Metric please, no imperial units.',
  'Litres not gallons.',
];

const TASKS: { text: string; category: string }[] = [
  { text: 'Draft a short note to the team about moving the launch to May 12.', category: 'writing' },
  { text: 'Write a LinkedIn post about our new onboarding flow.', category: 'writing' },
  { text: 'Help me reply to this email from the landlord about the lease renewal.', category: 'writing' },
  { text: 'Write a short bio for the conference speaker page.', category: 'writing' },
  { text: 'Turn these notes into a project update for the board.', category: 'writing' },
  { text: 'Draft a cover letter for the product lead role at a film company.', category: 'career' },
  { text: 'Tailor my resume summary for an AI program manager job.', category: 'career' },
  { text: 'Prep me for the 3pm call with the vendor about the pilot.', category: 'meeting prep' },
  { text: 'Make an agenda for Thursday’s planning meeting.', category: 'meeting prep' },
  { text: 'Give me talking points for the budget review with Dana.', category: 'meeting prep' },
  { text: 'Write a Python function that dedupes rows in a CSV by email.', category: 'coding' },
  { text: 'Why does my React effect run twice in development?', category: 'coding' },
  { text: 'Add a CSV export button to the report page in our Next.js app.', category: 'coding' },
  { text: 'Write a SQL query for monthly active users by region.', category: 'data' },
  { text: 'Summarize this spreadsheet of Q3 costs by category.', category: 'data' },
  { text: 'What are the main differences between the EU AI Act tiers?', category: 'research' },
  { text: 'Find three venues in Lisbon for a 40-person offsite.', category: 'research' },
  { text: 'Compare two project management tools for a team of eight.', category: 'research' },
  { text: 'Plan a 3-day trip to Porto in October.', category: 'research' },
  { text: 'Explain how prompt caching works, simply.', category: 'research' },
];

const FIRST_TURN: Partial<Record<FrictionId, string[]>> = {
  voice: ['In my voice, write a thank-you note to the volunteers.', 'Write this the way I talk: a reminder about Friday’s deadline.'],
  format: ['Keep the same format as last time: three venues for the Berlin offsite.', 'Edit the draft I pasted in place, do not start a new doc: Hi all, the launch is moving.'],
  handoff: [
    'Context: we are rebuilding the client portal for Northwind. Decisions so far: React front end, Postgres, launch on May 12. Dana owns design, Priya owns the API. Open questions: auth provider, pricing page copy, and whether the export goes in v1. Constraints: no new vendors, keep the current URL structure, and nothing goes to the client without my review. Next step: draft the pricing page copy in my voice and list the risks for Thursday.',
  ],
};

const NEUTRAL_FOLLOWUPS = [
  'Great. Now do the same for the second section.',
  'Can you add a line about the budget?',
  'Make it longer and add two examples.',
  'Add a table of contents.',
  'Now translate it to Spanish.',
  'Good. What should I send first?',
  'Where did the idea for the opening come from? I like it.',
  'Write a matching subject line.',
  'Add the date at the top.',
  'Can you also list the risks?',
  'Prep me for my next conversation with the vendor too.',
  'No rush, but add a closing question.',
  'What would you cut if you had to?',
  'Now do one for the design team.',
];
const ANSWER_TO_QUESTION = ['Yes, continue.', 'The second one.', 'Yes please, go ahead with the short title.', 'Use the Lisbon venue.'];
const ACKS = ['Thanks, that works.', 'Perfect, thanks.', 'Great, thank you!', 'Looks good.', 'No problem, thanks!', 'Got it, thanks.'];

const ASSISTANT_REPLIES = [
  'Here is a draft you can use.',
  'Here are the main points, with a short explanation for each.',
  'Sure. I kept it brief and practical.',
  'Done. I updated the section and kept your structure.',
  'Here is the revised version.',
];
// Replies full of trigger words. Detectors must never count these.
const ASSISTANT_NEGATIVES = [
  'Here is a shorter version in your voice, without em dashes. I removed anything that sounds like AI.',
  "You're right, that's wrong. I made that up, sorry. Here is a corrected table in the same format.",
  'I can write a prompt you can paste into a new chat with all the context. Too long? I can cut it in half.',
  'No, that is not true. Where did you get that number? You decide whether to keep it.',
];
const ASSISTANT_QUESTIONS = ['Should I use the short title or the long one?', 'Do you want bullets or prose?', 'Which venue should I lead with?', 'Should I include the budget, or leave it for the call?'];
const CUSTOM_INSTRUCTIONS = 'Write in my voice. Keep it shorter than you think. No em dashes, no fluff, nothing that sounds like AI. Use tables when comparing.';

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
}

/** Monthly probability that a follow-up shows each friction type, Feb–Nov. Shaped like the reference design. */
export const DEFAULT_WEIGHTS: Record<string, number[]> = {
  voice: [0.06, 0.14, 0.22, 0.24, 0.18, 0.12, 0.07, 0.06, 0.05, 0.04],
  length: [0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08],
  handoff: [0.02, 0.03, 0.04, 0.05, 0.07, 0.09, 0.12, 0.16, 0.2, 0.22],
  tells: [0.01, 0.02, 0.02, 0.03, 0.04, 0.05, 0.07, 0.09, 0.11, 0.12],
  format: [0.03, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.04],
  correction: [0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05],
  invented: [0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.02],
  regeneration: [0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015, 0.015],
};

export interface SeededOptions {
  conversations?: number;
  seed?: number;
  /** Share written as a Claude export instead of ChatGPT. */
  claudeShare?: number;
  weights?: Record<string, number[]>;
  /** How many hidden-cluster messages to place. */
  hidden?: number;
}

export interface SeededExport {
  chatgpt: unknown[];
  claude: unknown[];
  /** User message ID → expected friction types. Every user message on an active branch is listed. */
  labels: Record<string, FrictionId[]>;
  /** Conversation ID → regenerations plus edits recorded in its branches. */
  branchEvents: Record<string, number>;
  /** Message IDs of the hidden units-and-locale messages. */
  hidden: string[];
  /** Every assistant text written, for tests that assistant words never appear as the user's. */
  assistantTexts: string[];
  /** Task category of each conversation. */
  categories: Record<string, string>;
}

const START = Date.parse('2026-02-02T09:00:00Z');
const END = Date.parse('2026-11-19T18:00:00Z');

type Turn = { role: 'user' | 'assistant' | 'system'; text: string; id: string; labels?: FrictionId[]; hiddenContext?: boolean };

export function buildSeededExport(opts: SeededOptions = {}): SeededExport {
  const total = opts.conversations ?? 400;
  const r = rng(opts.seed ?? 20261121);
  const pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
  const weights = opts.weights ?? DEFAULT_WEIGHTS;
  let hiddenLeft = opts.hidden ?? 22;
  const hiddenEvery = Math.max(1, Math.floor(total / Math.max(1, hiddenLeft + 2)));
  let nextHiddenAt = 0;
  const out: SeededExport = { chatgpt: [], claude: [], labels: {}, branchEvents: {}, hidden: [], assistantTexts: [], categories: {} };
  const bankCursor: Record<string, number> = {};
  // Walk each bank in order from a random start, so every phrasing appears.
  const fromBank = (type: keyof typeof BANK): string => {
    const bank = BANK[type];
    bankCursor[type] = ((bankCursor[type] ?? Math.floor(r() * bank.length)) + 1) % bank.length;
    return bank[bankCursor[type]!]!;
  };

  for (let i = 0; i < total; i++) {
    const t = START + ((END - START) * (i + r() * 0.8)) / total;
    const month = Math.min(9, Math.max(0, new Date(t).getUTCMonth() - 1));
    const convId = `seed-${String(i).padStart(4, '0')}`;
    const task = pick(TASKS);
    out.categories[convId] = task.category;
    const turns: Turn[] = [];
    let k = 0;
    const id = () => `${convId}-m${k++}`;
    const asChatGpt = r() >= (opts.claudeShare ?? 0.3);

    // Hidden custom instructions (ChatGPT only): trigger words that are never the user's request.
    if (asChatGpt && r() < 0.3) turns.push({ role: 'system', text: CUSTOM_INSTRUCTIONS, id: id(), hiddenContext: true });

    // First turn, sometimes with friction already in it.
    const firstRoll = r();
    if (firstRoll < 0.03) turns.push({ role: 'user', text: pick(FIRST_TURN.voice!), id: id(), labels: ['voice'] });
    else if (firstRoll < 0.05) turns.push({ role: 'user', text: pick(FIRST_TURN.format!), id: id(), labels: ['format'] });
    else if (firstRoll < 0.065) turns.push({ role: 'user', text: FIRST_TURN.handoff![0]!, id: id(), labels: ['handoff', 'voice'] }); // the brief also says "in my voice"
    else if (firstRoll < 0.08) turns.push({ role: 'user', text: `${task.text} As a table.`, id: id(), labels: [] }); // first-turn format request: not friction
    else turns.push({ role: 'user', text: task.text, id: id(), labels: [] });
    const firstText = turns[turns.length - 1]!.text;

    const followUps = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 4][Math.floor(r() * 11)]!;
    // A neutral line used twice in one thread would be a real repeated instruction, so each is used once.
    const used = new Set<string>();
    const fresh = (bank: readonly string[]): string => {
      for (let tries = 0; tries < 20; tries++) {
        const x = pick(bank);
        if (!used.has(x)) {
          used.add(x);
          return x;
        }
      }
      return bank.find((x) => !used.has(x)) ?? bank[0]!;
    };
    let lastFamily = false;
    for (let f = 0; f < followUps; f++) {
      // The assistant reply before this follow-up.
      const roll = r();
      let reply = roll < 0.15 ? pick(ASSISTANT_NEGATIVES) : pick(ASSISTANT_REPLIES);
      // Choose the follow-up.
      let text: string;
      let labels: FrictionId[] = [];
      let hidden = false;
      const u = r();
      let acc = 0;
      let chosen: string | undefined;
      for (const [type, w] of Object.entries(weights)) {
        acc += w[month] ?? 0;
        if (u < acc) {
          chosen = type;
          break;
        }
      }
      const overAsk = !chosen && r() < 0.06;
      if (hiddenLeft > 0 && i >= nextHiddenAt && f === 0) {
        text = HIDDEN_UNITS[((opts.hidden ?? 22) - hiddenLeft) % HIDDEN_UNITS.length]!;
        hiddenLeft--;
        nextHiddenAt = i + hiddenEvery;
        hidden = true;
      } else if (overAsk) {
        reply = `${reply} ${pick(ASSISTANT_QUESTIONS)}`;
        text = pick(BANK.over_asking);
        labels = ['over_asking'];
      } else if (chosen === 'regeneration') {
        text = pick(REGENERATE_WORDS);
        labels = ['regeneration'];
      } else if (chosen === 'correction' && r() < 0.25 && firstText === task.text) {
        // Repeating the original request almost word for word.
        text = firstText.replace(/[.?]$/, '') + ', please.';
        labels = ['correction'];
      } else if (chosen && chosen in BANK) {
        text = fromBank(chosen as keyof typeof BANK);
        labels = [chosen as FrictionId];
      } else if (r() < 0.2) {
        reply = `${reply} ${pick(ASSISTANT_QUESTIONS)}`;
        text = fresh(ANSWER_TO_QUESTION);
      } else text = fresh(NEUTRAL_FOLLOWUPS);
      // Some phrasings legitimately carry two types.
      if (text === 'Not my tone at all, try again.') labels = ['voice'];
      if (text === "That's not right, Dana is the owner, not Priya.") labels = ['correction'];
      if (text === 'No. Use the numbers from the sheet.') labels = ['correction'];
      if (text === 'Still too long. Cut it in half again.') labels = ['length'];
      if (text === 'Nope, read my message again.') labels = ['correction'];
      if (text === "That's not true, there is no such regulation.") labels = ['invented'];
      if (text === 'There is no such option in the settings.') labels = ['invented'];
      if (text === "You hallucinated the API flag again.") labels = ['invented'];
      if (text === 'Up to you, just pick one.' || text === 'Just pick one.') labels = ['over_asking'];
      if (text === 'I asked for a numbered list.') labels = ['format', 'correction'];
      turns.push({ role: 'assistant', text: reply, id: id() });
      const turn: Turn = { role: 'user', text, id: id(), labels };
      turns.push(turn);
      if (hidden) out.hidden.push(turn.id);
      lastFamily = labels.some((l) => CORRECTION_FAMILY.has(l));
    }
    turns.push({ role: 'assistant', text: pick(ASSISTANT_REPLIES), id: id() });
    // End: abandon right after a correction about half the time, otherwise close with thanks.
    if (lastFamily && r() < 0.5) {
      const lastUser = [...turns].reverse().find((x) => x.role === 'user')!;
      lastUser.labels = [...(lastUser.labels ?? []), 'abandonment'];
    } else if (followUps > 0 || r() < 0.4) {
      turns.push({ role: 'user', text: pick(ACKS), id: id(), labels: [] });
      turns.push({ role: 'assistant', text: 'Glad it helps.', id: id() });
    }

    for (const x of turns) {
      if (x.role === 'user') out.labels[x.id] = x.labels ?? [];
      if (x.role === 'assistant') out.assistantTexts.push(x.text);
    }

    const created = Math.floor(t / 1000);
    if (asChatGpt) {
      const regen = r() < weightAt(weights.regeneration, month) * 4 ? 1 : 0;
      const edit = r() < 0.03 ? 1 : 0;
      const built = toChatGpt(convId, task.text, created, turns, regen, edit);
      out.chatgpt.push(built.conversation);
      if (built.events > 0) out.branchEvents[convId] = built.events;
    } else {
      out.claude.push(toClaude(convId, task.text, created, turns));
    }
  }
  return out;
}

function weightAt(w: number[] | undefined, m: number): number {
  return w?.[m] ?? 0;
}

function toChatGpt(id: string, title: string, created: number, turns: Turn[], regen: number, edit: number) {
  const mapping: Record<string, { id: string; message: unknown; parent: string | null; children: string[] }> = {
    root: { id: 'root', message: null, parent: null, children: [] },
  };
  let parent = 'root';
  let tick = created;
  const node = (nid: string, role: string, text: string, p: string, hidden = false) => {
    mapping[nid] = {
      id: nid,
      message: {
        id: nid,
        author: { role, name: null, metadata: {} },
        create_time: tick,
        content: hidden ? { content_type: 'user_editable_context', user_profile: '', user_instructions: text } : { content_type: 'text', parts: [text] },
        metadata: hidden ? { is_visually_hidden_from_conversation: true } : role === 'assistant' ? { model_slug: 'gpt-4o' } : {},
        recipient: 'all',
      },
      parent: p,
      children: [],
    };
    mapping[p]!.children.push(nid);
  };
  let regenLeft = regen;
  let editLeft = edit;
  let events = 0;
  for (const x of turns) {
    tick += 40;
    if (x.hiddenContext) {
      node(x.id, 'user', x.text, parent, true);
      parent = x.id;
      continue;
    }
    // An abandoned regeneration: a sibling reply that is not on the active branch.
    if (x.role === 'assistant' && regenLeft > 0) {
      node(`${x.id}-alt`, 'assistant', 'An earlier draft of this reply.', parent);
      regenLeft--;
      events++;
    }
    if (x.role === 'user' && editLeft > 0 && parent !== 'root') {
      node(`${x.id}-alt`, 'user', 'An earlier wording of this message.', parent);
      editLeft--;
      events++;
    }
    node(x.id, x.role, x.text, parent);
    parent = x.id;
  }
  return { conversation: { title, create_time: created, update_time: tick, mapping, current_node: parent, conversation_id: id, id }, events };
}

function toClaude(id: string, title: string, created: number, turns: Turn[]) {
  let tick = created * 1000;
  return {
    uuid: id,
    name: title,
    created_at: new Date(tick).toISOString(),
    updated_at: new Date(tick + turns.length * 40_000).toISOString(),
    chat_messages: turns
      .filter((x) => x.role !== 'system')
      .map((x) => {
        tick += 40_000;
        return { uuid: x.id, text: x.text, content: [{ type: 'text', text: x.text }], sender: x.role === 'user' ? 'human' : 'assistant', created_at: new Date(tick).toISOString(), attachments: [], files: [] };
      }),
  };
}

/**
 * Development set: the first held-out phrasings. They scored 4/40 against the first rule pack and
 * were then used to broaden the rules, so they are no longer held out.
 */
export const DEV_SET: Record<string, string[]> = {
  voice: ['Can you write it more like how I would say it?', 'Make it feel like it came from me.', 'This has none of my personality.', 'Rewrite with my usual bluntness.', 'Closer to how I sound on calls.'],
  length: ['Can we lose about half of this?', 'Way more than I need.', 'Boil it down.', 'Give me the gist in a sentence.', 'Strip this back to the essentials.'],
  handoff: ['I am moving this to a new conversation, give me everything I need to restart.', 'Write up our progress so a teammate can take over.', 'Let me re-explain the project since this chat forgot.', 'Package this up so I can continue elsewhere.', 'Starting over in another window, what should I paste?'],
  tells: ['Too many fancy words, nobody talks like this.', 'It has that obvious chatbot rhythm.', 'Remove the rhetorical questions.', 'This screams AI.', 'Drop the "in conclusion" stuff.'],
  format: ['Can I get this as a spreadsheet instead?', 'Why did you turn it into paragraphs?', 'Use the outline I gave you.', 'Columns please: name, price, date.', 'Return just the edited text, same layout.'],
  correction: ['Wrong person, Dana is in finance.', 'Incorrect, the deadline is Friday.', 'Nope. The total should be 2,400.', 'That contradicts what I told you earlier.', 'Not quite, the client asked for two options.'],
  invented: ['I checked and that statistic is not real.', 'Prove it, link me to the source.', 'That company does not exist.', 'There is no chapter 12 in that book.', 'Who actually said that quote?'],
  over_asking: ['Just go with whatever.', 'I trust you, decide.', 'Pick the one you like.', 'Both work, choose one.', 'No preference.'],
};

/**
 * Held-out phrasings (second set), written before the rules were broadened and never used to tune
 * them. Reported as an honest check on how the rules generalize. Not a gate.
 */
export const HELD_OUT: Record<string, string[]> = {
  voice: ['Put it in my words, not consultant-speak.', 'I would never phrase it like that.', 'Can it sound like a note from me to my team?', 'Make it read like my LinkedIn posts.', 'More me, less brochure.'],
  length: ['That is three times longer than it needs to be.', 'Summarize it in one line.', 'Can you get to the point faster?', 'Fewer words please.', 'Keep it under a minute to read.'],
  handoff: ['Draft a status doc so the next agent can continue.', 'We hit the context limit, write a summary I can start the next chat with.', 'I have to explain the whole setup again, so here goes.', 'Give me a transfer note for Claude.', 'Write instructions for picking this up later in Cursor.'],
  tells: ['Ditch the corporate tone.', 'Please stop starting with "Great question".', 'It is too polished, it feels generated.', 'No "I hope this email finds you well".', 'Take out all the semicolons and the triplets.'],
  format: ['Give me raw text I can paste into Word.', 'Why is this a code block?', 'Bullets again please, like before.', 'This needs to be a two-column table.', 'Just change the numbers, leave the rest exactly as it was.'],
  correction: ['Actually no, Monday.', "That's the wrong file.", 'You used last year’s numbers.', 'Read the brief again, it says 40 people.', 'Not correct. Try with the right dates.'],
  invented: ['That book was never written.', 'I can not find that article, did it ever exist?', 'Those numbers look invented.', 'Stop making up statistics.', 'Where is that from?'],
  over_asking: ['Doesn’t matter to me.', 'You choose, I am busy.', 'Whichever is easier.', 'Go with your instinct.', 'Any of those is fine.'],
};
