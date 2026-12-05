import { useEffect, useId, useState } from 'react';
import { btn, cx } from '../lib/ui';

/**
 * Optional sign-up for Umpteenth Notes, the newsletter. The only thing it ever sends is the email
 * address typed here, to this site (Netlify Forms, form "notes"; the static copy Netlify reads is in
 * index.html). It never sends the export, the audit or anything else from this browser, and nothing is
 * gated behind it.
 */

const DONE_KEY = 'umpteenth.notes.signedUp';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function signedUp(): boolean {
  try {
    return localStorage.getItem(DONE_KEY) === '1';
  } catch {
    return false;
  }
}

/** True while someone is part-way through typing their email, so a finished audit waits for them. */
let typing = false;
export const notesInProgress = () => typing;

export const NOTES_PERKS = [
  'Custom-instruction tricks that cut the follow-ups',
  'Prompt hacks for ChatGPT, Claude and coding agents',
  'New patterns Umpteenth can catch, as they ship',
  'A nudge to re-run your audit and see what changed',
];

export function NotesSignup({ source, variant = 'card' }: { source: 'loading' | 'report' | 'landing'; variant?: 'card' | 'loading' }) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>(() => (signedUp() ? 'done' : 'idle'));
  const [hidden] = useState(() => signedUp());
  useEffect(() => {
    typing = state !== 'done' && email.trim().length > 0;
    return () => {
      typing = false;
    };
  }, [email, state]);
  if (hidden) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL.test(email.trim())) {
      setState('error');
      return;
    }
    setState('sending');
    try {
      const body = new URLSearchParams({ 'form-name': 'notes', email: email.trim(), source, 'bot-field': '' });
      const res = await fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });
      if (!res.ok) throw new Error(String(res.status));
      try {
        localStorage.setItem(DONE_KEY, '1');
      } catch {
        /* Storage can be off; the thank-you still shows. */
      }
      setState('done');
    } catch {
      setState('error');
    }
  };

  const loading = variant === 'loading';
  return (
    <section aria-labelledby={`${id}-title`} data-notes="" className={cx('rounded-panel border border-line bg-white', loading ? 'p-6' : 'p-6 sm:p-8')}>
      {state === 'done' ? (
        <p role="status" className="m-0 text-body">
          <span className="font-semibold">You’re on the list.</span> The first Umpteenth Notes arrives next month. Your chats stayed in this browser.
        </p>
      ) : (
        <>
          <p className="m-0 text-small font-semibold uppercase tracking-wide text-slate">{loading ? 'While you wait' : 'Free, once a month'}</p>
          <h2 id={`${id}-title`} className="m-0 mt-1.5 font-display font-normal text-subsection">
            Stop repeating yourself to AI, a little more each month
          </h2>
          <p className="m-0 mt-2 text-body text-slate">Umpteenth Notes is one short email a month:</p>
          <ul className="m-0 mt-3 flex list-disc flex-col gap-1.5 pl-5 text-body">
            {NOTES_PERKS.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <form className="mt-5 flex flex-wrap gap-2.5" onSubmit={submit} noValidate>
            <label htmlFor={`${id}-email`} className="sr-only">
              Email address
            </label>
            <input
              id={`${id}-email`}
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (state === 'error') setState('idle');
              }}
              aria-invalid={state === 'error'}
              aria-describedby={`${id}-note`}
              className="min-h-11 min-w-0 flex-1 basis-56 rounded-pill border border-line bg-white px-4 text-base"
            />
            <button type="submit" className={btn.primary} disabled={state === 'sending'}>
              {state === 'sending' ? 'Sending…' : 'Send me the notes'}
            </button>
          </form>
          <p id={`${id}-note`} className="m-0 mt-2.5 text-small text-slate" role={state === 'error' ? 'alert' : undefined}>
            {state === 'error' ? 'That didn’t go through. Check the address and try again.' : 'Only your email is sent, to umpteenth.app. Never your chats or your audit. Unsubscribe anytime.'}
          </p>
        </>
      )}
    </section>
  );
}
