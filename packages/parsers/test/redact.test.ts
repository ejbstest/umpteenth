import { redactionSeed } from '@afterword/fixtures';
import { describe, expect, it } from 'vitest';
import { parseExport, redact, redactText } from '../src';
import { fixtureBytes } from './helpers';

const seed = redactionSeed();
const ORIGINALS = [
  'jordan.rivera@example.com',
  'j.rivera+work@mail.example.org',
  '415-555-0134',
  '(212) 555-0188',
  '+44 20 7946 0958',
  'sk-proj-AbCdEfGhIjKlMnOpQrStUvWx123456',
  'sk-ant-api03-ZyXwVuTsRqPoNmLkJiHg-0987654321',
  'AKIAIOSFODNN7EXAMPLE',
  'ghp_aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789',
  'xoxb-1234567890-abcdefghij',
  '4242 4242 4242 4242',
  '5555-5555-5555-4444',
  'Priya Natarajan',
  'priya',
  'Jordan Rivera',
];

describe('redaction', () => {
  it('catches every seeded email, phone, key, card and listed name', async () => {
    const parsed = await parseExport(fixtureBytes('redaction/seeded.jsonl'));
    const { conversations, report } = redact(parsed.conversations, { names: seed.names });
    expect(report.byType).toEqual(seed.expected);
    const all = JSON.stringify(conversations);
    for (const o of ORIGINALS) expect(all, o).not.toContain(o);
    expect(report.conversationsAffected).toBe(1);
    expect(report.messagesAffected).toBe(6);
  });

  it('leaves dates, amounts and non-Luhn digit runs alone', async () => {
    const parsed = await parseExport(fixtureBytes('redaction/seeded.jsonl'));
    const { conversations } = redact(parsed.conversations, { names: seed.names });
    const text = conversations[0]!.messages.map((m) => m.text).join('\n');
    expect(text).toContain('2026-05-12 at 10:30, budget 18450, year 2026');
    expect(text).toContain('1234 5678 9012 3456');
  });

  it('gives the same value the same placeholder, and keeps no map unless asked', () => {
    const out = redactText('a@example.com then a@example.com then b@example.com');
    expect(out).toBe('[EMAIL_1] then [EMAIL_1] then [EMAIL_2]');
  });

  it('returns a reversible map only with keepMap', async () => {
    const parsed = await parseExport(fixtureBytes('redaction/seeded.jsonl'));
    expect(redact(parsed.conversations, { names: seed.names }).report.map).toBeUndefined();
    const { report } = redact(parsed.conversations, { names: seed.names, keepMap: true });
    expect(report.map!['[EMAIL_1]']).toBe('jordan.rivera@example.com');
  });

  it('can limit redaction to chosen types', () => {
    expect(redactText('mail a@example.com, call 415-555-0134', { types: ['phone'] })).toBe('mail a@example.com, call [PHONE_1]');
  });

  it('matches names on word boundaries in any script', () => {
    expect(redactText('Zoë met Zoëy and zoë.', { names: ['Zoë'] })).toBe('[NAME_1] met Zoëy and [NAME_1].');
  });

  it('does not change its input', async () => {
    const parsed = await parseExport(fixtureBytes('redaction/seeded.jsonl'));
    const before = JSON.stringify(parsed.conversations);
    redact(parsed.conversations, { names: seed.names });
    expect(JSON.stringify(parsed.conversations)).toBe(before);
  });
});
