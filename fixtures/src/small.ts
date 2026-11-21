/**
 * Small synthetic exports, one per provider. Every name, address and number here is invented.
 * `pnpm --filter @umpteenth/fixtures build` rewrites the files in fixtures/<provider>/.
 */

const t = (iso: string) => Date.parse(iso) / 1000;

type GptNode = { id: string; message: Record<string, unknown> | null; parent: string | null; children: string[] };

function gptMsg(id: string, role: string, content: Record<string, unknown>, at: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    author: { role, name: null, metadata: {} },
    create_time: t(at),
    update_time: null,
    content,
    status: 'finished_successfully',
    end_turn: role === 'assistant' ? true : null,
    weight: 1,
    metadata: {},
    recipient: 'all',
    channel: null,
    ...extra,
  };
}

const text = (...parts: string[]) => ({ content_type: 'text', parts });

function tree(nodes: [id: string, parent: string | null, message: Record<string, unknown> | null][]): Record<string, GptNode> {
  const map: Record<string, GptNode> = {};
  for (const [id, parent, message] of nodes) map[id] = { id, message, parent, children: [] };
  for (const [id, parent] of nodes) if (parent) map[parent]!.children.push(id);
  return map;
}

export function chatgptExport() {
  // 1. A branched conversation: one regenerated reply and one edited follow-up.
  const branched = {
    title: 'Launch note for the team',
    create_time: t('2026-04-09T14:00:00Z'),
    update_time: t('2026-04-09T14:12:00Z'),
    mapping: tree([
      ['root', null, null],
      ['sys', 'root', gptMsg('sys', 'system', text(''), '2026-04-09T14:00:00Z', { metadata: { is_visually_hidden_from_conversation: true } })],
      ['u1', 'sys', gptMsg('u1', 'user', text('Draft a short note to the team about moving the launch to May 12.'), '2026-04-09T14:00:05Z')],
      ['a1', 'u1', gptMsg('a1', 'assistant', text("Subject: Exciting Update on Our Launch Timeline!\n\nHi team, I'm thrilled to share that we're moving our launch to May 12…"), '2026-04-09T14:00:20Z', { metadata: { model_slug: 'gpt-4o' } })],
      ['a1b', 'u1', gptMsg('a1b', 'assistant', text('Hi team, the launch moves to May 12. The extra two weeks go to onboarding fixes. Questions to Dana.'), '2026-04-09T14:01:10Z', { metadata: { model_slug: 'gpt-4o' } })],
      ['u2', 'a1b', gptMsg('u2', 'user', text('Rewrite this in my voice. Less formal.'), '2026-04-09T14:05:00Z')],
      ['a2', 'u2', gptMsg('a2', 'assistant', text('Hey all, quick one: launch is now May 12.'), '2026-04-09T14:05:12Z', { metadata: { model_slug: 'gpt-4o' } })],
      ['u2b', 'a1b', gptMsg('u2b', 'user', text('Shorter. Half this. And put the date in a table.'), '2026-04-09T14:06:00Z')],
      ['a3', 'u2b', gptMsg('a3', 'assistant', text('Launch moves to May 12.\n\n| Item | Date |\n|---|---|\n| Launch | May 12 |\n\n```text\nLaunch: May 12\n```'), '2026-04-09T14:06:15Z', { metadata: { model_slug: 'gpt-4o' } })],
    ]),
    moderation_results: [],
    current_node: 'a3',
    plugin_ids: null,
    conversation_id: 'chatgpt-branched-0001',
    conversation_template_id: null,
    gizmo_id: null,
    is_archived: false,
    safe_urls: [],
    default_model_slug: 'gpt-4o',
    id: 'chatgpt-branched-0001',
  };

  // 2. Image upload, a code-interpreter call and its output, a quoted source, reasoning and an attachment.
  const tools = {
    title: 'Budget spreadsheet check',
    create_time: t('2026-06-02T09:30:00Z'),
    update_time: t('2026-06-02T09:34:00Z'),
    mapping: tree([
      ['r', null, null],
      ['ctx', 'r', gptMsg('ctx', 'user', { content_type: 'user_editable_context', user_profile: 'I run a small design studio.', user_instructions: 'Keep answers under 150 words.' }, '2026-06-02T09:30:00Z', { metadata: { is_visually_hidden_from_conversation: true } })],
      [
        'q1',
        'ctx',
        gptMsg(
          'q1',
          'user',
          { content_type: 'multimodal_text', parts: [{ content_type: 'image_asset_pointer', asset_pointer: 'file-service://file-synthetic01', size_bytes: 1024, width: 800, height: 600 }, 'What is the total in column C?'] },
          '2026-06-02T09:30:10Z',
          { metadata: { attachments: [{ id: 'file-synthetic02', name: 'q2-budget.csv', mime_type: 'text/csv' }] } },
        ),
      ],
      ['th', 'q1', gptMsg('th', 'assistant', { content_type: 'thoughts', thoughts: [{ summary: 'Reading the sheet', content: 'Column C holds monthly costs.' }] }, '2026-06-02T09:30:12Z')],
      ['py', 'th', gptMsg('py', 'assistant', { content_type: 'code', language: 'unknown', text: "import pandas as pd\ndf = pd.read_csv('q2-budget.csv')\ndf['C'].sum()" }, '2026-06-02T09:30:15Z', { recipient: 'python', metadata: { model_slug: 'gpt-4o' } })],
      ['out', 'py', gptMsg('out', 'tool', { content_type: 'execution_output', text: '18450' }, '2026-06-02T09:30:16Z', { author: { role: 'tool', name: 'python', metadata: {} } })],
      ['quote', 'out', gptMsg('quote', 'tool', { content_type: 'tether_quote', url: 'https://example.com/budget-guide', domain: 'example.com', title: 'Budget guide', text: 'Totals belong in the last row.' }, '2026-06-02T09:30:18Z')],
      ['ans', 'quote', gptMsg('ans', 'assistant', text('The total in column C is 18,450.'), '2026-06-02T09:30:20Z', { metadata: { model_slug: 'gpt-4o' } })],
    ]),
    current_node: 'ans',
    conversation_id: 'chatgpt-tools-0002',
    id: 'chatgpt-tools-0002',
  };

  // 3. A content type the parser does not know, which must become a counted warning.
  const unknownType = {
    title: 'Odd content',
    create_time: t('2026-09-17T18:00:00Z'),
    update_time: t('2026-09-17T18:01:00Z'),
    mapping: tree([
      ['r', null, null],
      ['u', 'r', gptMsg('u', 'user', text('This does not sound like me at all.'), '2026-09-17T18:00:00Z')],
      ['w', 'u', gptMsg('w', 'assistant', { content_type: 'mystery_widget', payload: 42 }, '2026-09-17T18:00:05Z')],
      ['a', 'w', gptMsg('a', 'assistant', text('Understood. Here is a plainer version.'), '2026-09-17T18:00:10Z')],
    ]),
    current_node: 'a',
    conversation_id: 'chatgpt-unknown-0003',
    id: 'chatgpt-unknown-0003',
  };
  return [branched, tools, unknownType];
}

export function claudeExport() {
  const conversations = [
    {
      uuid: 'claude-conv-0001',
      name: 'Grant application tone',
      summary: '',
      created_at: '2026-05-02T10:00:00.000000Z',
      updated_at: '2026-05-02T10:20:00.000000Z',
      account: { uuid: 'acct-synthetic' },
      chat_messages: [
        {
          uuid: 'c1-m1',
          text: 'Try again in the tone of my last email.',
          content: [{ start_timestamp: '2026-05-02T10:00:00Z', stop_timestamp: '2026-05-02T10:00:00Z', type: 'text', text: 'Try again in the tone of my last email.', citations: [] }],
          sender: 'human',
          created_at: '2026-05-02T10:00:00.000000Z',
          updated_at: '2026-05-02T10:00:00.000000Z',
          attachments: [{ file_name: 'last-email.txt', file_size: 512, file_type: 'text/plain', extracted_content: 'Hi Morgan, quick update on the grant.' }],
          files: [],
        },
        {
          uuid: 'c1-m2',
          text: 'Hi Morgan, quick update on the grant: the draft is attached.',
          content: [{ type: 'text', text: 'Hi Morgan, quick update on the grant: the draft is attached.', citations: [] }],
          sender: 'assistant',
          created_at: '2026-05-02T10:00:30.000000Z',
          updated_at: '2026-05-02T10:00:30.000000Z',
          attachments: [],
          files: [],
        },
      ],
    },
    {
      uuid: 'claude-conv-0002',
      name: 'Search for venue options',
      created_at: '2026-10-21T16:00:00.000000Z',
      updated_at: '2026-10-21T16:05:00.000000Z',
      chat_messages: [
        {
          uuid: 'c2-m1',
          text: 'Find three venues in Lisbon for 40 people. Keep the same format as last time.',
          content: [{ type: 'text', text: 'Find three venues in Lisbon for 40 people. Keep the same format as last time.' }],
          sender: 'human',
          created_at: '2026-10-21T16:00:00.000000Z',
          attachments: [],
          files: [{ file_name: 'venue-shortlist.png' }],
        },
        {
          uuid: 'c2-m2',
          text: '',
          content: [
            { type: 'thinking', thinking: 'The user wants a short list in their usual format.' },
            { type: 'tool_use', id: 'toolu_synthetic01', name: 'web_search', input: { query: 'Lisbon event venue 40 people' } },
            { type: 'tool_result', tool_use_id: 'toolu_synthetic01', name: 'web_search', content: [{ type: 'text', text: 'Result: Casa Exemplo, capacity 45.' }], is_error: false },
            { type: 'text', text: '1. Casa Exemplo (45 people)\n2. Armazém Teste (60 people)\n3. Sala Modelo (40 people)' },
          ],
          sender: 'assistant',
          created_at: '2026-10-21T16:00:40.000000Z',
          attachments: [],
          files: [],
        },
      ],
    },
  ];
  const projects = [
    {
      uuid: 'proj-0001',
      name: 'SBD project',
      description: 'Synthetic project',
      is_private: true,
      is_starter_project: false,
      prompt_template: '',
      created_at: '2026-03-01T00:00:00Z',
      updated_at: '2026-03-01T00:00:00Z',
      creator: { uuid: 'acct-synthetic', full_name: 'Sam Example' },
      docs: [],
    },
  ];
  // users.json must never be read; it holds account details.
  const users = [{ uuid: 'acct-synthetic', full_name: 'Sam Example', email_address: 'sam@example.com', verified_phone_number: '+1 555 010 0199' }];
  return { conversations, projects, users };
}

export function genericJsonl(): string {
  const lines = [
    { conversation: 'g1', title: 'Meeting prep', role: 'user', content: 'Prep me for the 3pm with the vendor. As a table.', ts: '2026-07-30T08:00:00Z' },
    { conversation: 'g1', role: 'assistant', content: 'Here are the points to cover.', ts: '2026-07-30T08:00:10Z' },
    { conversation: 'g1', role: 'user', content: 'Cut it to three sentences.', ts: '2026-07-30T08:01:00Z' },
    { conversation: 'g2', role: 'user', content: [{ type: 'text', text: 'Summarize where we are so I can continue in Claude Code.' }], ts: '2026-11-12T20:00:00Z' },
    { conversation: 'g2', role: 'assistant', content: 'Objective: ship the parser. Next: fixtures.', ts: '2026-11-12T20:00:09Z' },
  ];
  return lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
}

export function openaiMessages() {
  return {
    id: 'oa-1',
    title: 'Release notes',
    messages: [
      { role: 'system', content: 'You are a helpful assistant.' },
      { role: 'user', content: 'Write release notes for v2. No emoji.' },
      { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'get_changelog', arguments: '{"version":"2"}' } }] },
      { role: 'tool', tool_call_id: 'call_1', content: 'Added export. Fixed login.' },
      { role: 'assistant', content: [{ type: 'text', text: 'v2 adds export and fixes login.' }] },
    ],
  };
}

export function claudeCodeJsonl(): string {
  const base = { sessionId: 'cc-session-0001', cwd: '/Users/sam/code/umpteenth-demo', version: '2.0.0', gitBranch: 'main', userType: 'external', isSidechain: false };
  const lines = [
    { type: 'custom-title', customTitle: 'Add CSV export to the report', sessionId: 'cc-session-0001' },
    { type: 'atis-latch', sessionId: 'cc-session-0001', timestamp: '2026-11-03T09:59:59.000Z' },
    { ...base, type: 'user', uuid: 'cc-1', parentUuid: null, timestamp: '2026-11-03T10:00:00.000Z', message: { role: 'user', content: 'Add a CSV export to the report page. Edit the existing file in place.' } },
    { ...base, type: 'assistant', uuid: 'cc-2', parentUuid: 'cc-1', timestamp: '2026-11-03T10:00:05.000Z', message: { id: 'msg_1', role: 'assistant', model: 'claude-sonnet-4-5', content: [{ type: 'thinking', thinking: 'Find the report file first.', signature: 'x' }] } },
    { ...base, type: 'assistant', uuid: 'cc-3', parentUuid: 'cc-2', timestamp: '2026-11-03T10:00:06.000Z', message: { id: 'msg_1', role: 'assistant', model: 'claude-sonnet-4-5', content: [{ type: 'tool_use', id: 'toolu_1', name: 'Read', input: { file_path: 'src/report.ts' } }] } },
    { ...base, type: 'user', uuid: 'cc-4', parentUuid: 'cc-3', timestamp: '2026-11-03T10:00:07.000Z', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'export function report() {}' }] } },
    { ...base, type: 'user', uuid: 'cc-4b', parentUuid: 'cc-4', isMeta: true, timestamp: '2026-11-03T10:00:07.500Z', message: { role: 'user', content: 'Caveat: injected by the CLI.' } },
    { ...base, type: 'assistant', uuid: 'cc-5', parentUuid: 'cc-4', timestamp: '2026-11-03T10:00:09.000Z', message: { id: 'msg_2', role: 'assistant', model: 'claude-sonnet-4-5', content: [{ type: 'text', text: 'Should I add a header row?' }] } },
    { ...base, type: 'user', uuid: 'cc-6', parentUuid: 'cc-5', timestamp: '2026-11-03T10:01:00.000Z', message: { role: 'user', content: 'You decide.' } },
    { ...base, type: 'user', uuid: 'cc-7', parentUuid: 'cc-6', isSidechain: true, timestamp: '2026-11-03T10:01:01.000Z', message: { role: 'user', content: 'Subagent prompt' } },
    { ...base, type: 'user', uuid: 'cc-8', parentUuid: 'cc-6', isCompactSummary: true, isVisibleInTranscriptOnly: true, timestamp: '2026-11-03T11:00:00.000Z', message: { role: 'user', content: 'This session is being continued from a previous conversation. Summary: shorter, in my voice.' } },
    { ...base, type: 'user', uuid: 'cc-9', parentUuid: 'cc-8', timestamp: '2026-11-03T11:00:05.000Z', message: { role: 'user', content: '<command-name>/clear</command-name>' } },
    { type: 'file-history-snapshot', messageId: 'cc-6', snapshot: {} },
  ];
  return lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
}

export function codexJsonl(): string {
  const lines = [
    { timestamp: '2026-10-15T12:00:00.000Z', type: 'session_meta', payload: { id: 'codex-session-0001', timestamp: '2026-10-15T12:00:00.000Z', cwd: '/Users/sam/code/sheet-tool', originator: 'codex_cli_rs', cli_version: '0.130.0', instructions: null } },
    { timestamp: '2026-10-15T12:00:00.100Z', type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '<environment_context>\n  <cwd>/Users/sam/code/sheet-tool</cwd>\n</environment_context>' }] } },
    { timestamp: '2026-10-15T12:00:01.000Z', type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'That should have been a table. Fix the output format.' }] } },
    { timestamp: '2026-10-15T12:00:01.050Z', type: 'event_msg', payload: { type: 'user_message', message: 'That should have been a table. Fix the output format.' } },
    { timestamp: '2026-10-15T12:00:02.000Z', type: 'turn_context', payload: { cwd: '/Users/sam/code/sheet-tool', model: 'gpt-5-codex' } },
    { timestamp: '2026-10-15T12:00:03.000Z', type: 'response_item', payload: { type: 'reasoning', summary: [{ type: 'summary_text', text: 'Switch to a Markdown table.' }], encrypted_content: null } },
    { timestamp: '2026-10-15T12:00:04.000Z', type: 'response_item', payload: { type: 'function_call', name: 'shell', arguments: '{"command":["sed","-n","1,20p","out.md"]}', call_id: 'call_a' } },
    { timestamp: '2026-10-15T12:00:05.000Z', type: 'response_item', payload: { type: 'function_call_output', call_id: 'call_a', output: '{"output":"a,b\\n1,2","metadata":{"exit_code":0}}' } },
    { timestamp: '2026-10-15T12:00:06.000Z', type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: '| a | b |\n|---|---|\n| 1 | 2 |' }] } },
    { timestamp: '2026-10-15T12:00:07.000Z', type: 'token_usage_record', payload: { total: 1200 } },
    {
      timestamp: '2026-10-15T12:01:00.000Z',
      type: 'response_item',
      payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '# AGENTS.md instructions for /Users/sam/code/sheet-tool\n\nUse pnpm.' }, { type: 'input_image', image_url: 'data:image/png;base64,AAAA' }, { type: 'input_text', text: 'Same format as this screenshot, please.' }] },
    },
    { timestamp: '2026-10-15T12:01:02.000Z', type: 'response_item', payload: { type: 'custom_tool_call', name: 'apply_patch', input: '*** Begin Patch', call_id: 'call_b', status: 'completed' } },
    { timestamp: '2026-10-15T12:01:03.000Z', type: 'response_item', payload: { type: 'custom_tool_call_output', call_id: 'call_b', output: [{ type: 'input_text', text: 'Patched out.md' }] } },
    { timestamp: '2026-10-15T12:01:04.000Z', type: 'response_item', payload: { type: 'compaction', encrypted_content: 'x' } },
    // A reviewer subagent session in the same file: its prompts are written by Codex, so it is left out.
    { timestamp: '2026-10-15T13:00:00.000Z', type: 'session_meta', payload: { id: 'codex-guardian-0002', timestamp: '2026-10-15T13:00:00.000Z', cwd: '/Users/sam/code/sheet-tool', source: { subagent: { other: 'guardian' } } } },
    { timestamp: '2026-10-15T13:00:01.000Z', type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Review this transcript. That is wrong, try again.' }] } },
  ];
  return lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
}

export function geminiActivity() {
  return [
    { header: 'Gemini Apps', title: 'Prompted Make this sound less robotic. Like a person wrote it.', time: '2026-10-01T09:00:30.000Z', products: ['Gemini Apps'], activityControls: ['Gemini Apps Activity'] },
    { header: 'Gemini Apps', title: 'Prompted Rewrite the intro for my newsletter about cycling routes', time: '2026-10-01T09:00:00.000Z', products: ['Gemini Apps'], activityControls: ['Gemini Apps Activity'] },
    { header: 'Gemini Apps', title: 'Prompted Plan a 3-day trip to Porto', time: '2026-10-04T18:00:00.000Z', products: ['Gemini Apps'], activityControls: ['Gemini Apps Activity'] },
    { header: 'Search', title: 'Searched for weather', time: '2026-10-04T18:10:00.000Z', products: ['Search'] },
  ];
}

export function perplexityMarkdown(): string {
  return [
    '# What changed in the EU AI Act timeline this year?',
    '',
    'The main obligations for general-purpose models started applying in August [1].',
    '',
    '[1]: https://example.org/ai-act-timeline',
    '',
    '# Shorter. Three bullets.',
    '',
    '- GPAI obligations apply from August',
    '- High-risk rules come later',
    '- See the [official summary](https://example.org/summary)',
    '',
    'Answer from Perplexity: pplx.ai/share',
    '',
  ].join('\n');
}

export function redactionSeed() {
  // Every value here is fake. Counts are asserted in the redaction test.
  const user = [
    'Email me at jordan.rivera@example.com or j.rivera+work@mail.example.org.',
    'Call 415-555-0134 or (212) 555-0188, or from abroad +44 20 7946 0958.',
    'My OpenAI key is sk-proj-AbCdEfGhIjKlMnOpQrStUvWx123456 and Anthropic is sk-ant-api03-ZyXwVuTsRqPoNmLkJiHg-0987654321.',
    'AWS AKIAIOSFODNN7EXAMPLE, GitHub ghp_aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789, Slack xoxb-1234567890-abcdefghij.',
    'Card 4242 4242 4242 4242, also 5555-5555-5555-4444. Order number 1234 5678 9012 3456 is not a card.',
    'Ask Priya Natarajan and priya about it; Jordan Rivera agreed.',
    'The meeting is on 2026-05-12 at 10:30, budget 18450, year 2026.',
  ];
  return {
    messages: user.map((content, i) => ({ conversation: 'seed', ...(i === 0 ? { title: 'Redaction seed' } : {}), role: 'user', content, ts: `2026-05-${String(10 + i).padStart(2, '0')}T10:00:00Z` })),
    names: ['Priya Natarajan', 'Priya', 'Jordan Rivera'],
    expected: { email: 2, phone: 3, api_key: 5, card: 2, name: 3 },
  };
}
