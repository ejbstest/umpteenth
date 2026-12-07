import { strToU8, zipSync } from 'fflate';

// Fictional turns. The last branch crosses two invisible parents and ends in an empty turn.
export const garden = [{
  uuid: 'garden',
  name: 'A rooftop orchard',
  chat_messages: [
    { uuid: 'ask', sender: 'human', text: 'Where can we grow pears?' },
    { uuid: 'old', parent_message_uuid: 'ask', sender: 'assistant', text: 'Earlier branch.' },
    { uuid: 'think', parent_message_uuid: 'ask', sender: 'assistant', text: 'Hidden fallback',
      content: [{ type: 'thinking', thinking: 'Private reasoning' }] },
    { uuid: 'empty', parent_message_uuid: 'think', sender: 'assistant', content: [], text: '' },
    { uuid: 'answer', parent_message_uuid: 'empty', sender: 'assistant', content: [{ type: 'text', text: 'Try the roof.' }] },
    { uuid: 'detail', parent_message_uuid: 'answer', sender: 'human', text: 'How much light?', content: [] },
    { uuid: 'meta', parent_message_uuid: 'detail', sender: 'assistant', text: 'Hidden metadata',
      content: [{ type: 'token_budget' }, { type: 'injected_prompt_block', text: 'Private instructions' }] },
    { uuid: 'tools', parent_message_uuid: 'meta', sender: 'assistant', text: 'Hidden tool fallback',
      content: [{ type: 'tool_use', name: 'sunlight' }, { type: 'tool_result', content: 'Six hours' }] },
    { uuid: 'reply', parent_message_uuid: 'tools', sender: 'assistant', text: 'Give them six hours.' },
    { uuid: 'tail', parent_message_uuid: 'reply', sender: 'assistant', text: '' },
  ],
}];

// Reuse one small compressed fixture to exercise the real limit without a huge file on disk.
export function paddedClaudeZip() {
  const part = (uuid: string) => {
    const bytes = new Uint8Array(16 * 1024 * 1024).fill(32);
    bytes.set(strToU8(JSON.stringify([{ uuid, chat_messages: [garden[0]!.chat_messages[0]] }])));
    return bytes;
  };
  return zipSync({
    'conversations.json': part('garden'),
    'other/conversations.json': part('terrace'),
    'users.json': strToU8('[]'),
  });
}
