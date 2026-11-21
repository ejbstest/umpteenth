/** Shared class lists for controls. Values come from tokens (see styles/tokens.css). */
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

const pill = 'inline-flex items-center justify-center gap-2 min-h-11 rounded-pill font-semibold text-ui no-underline disabled:opacity-60';
export const btn = {
  primary: cx(pill, 'px-4.5 border-0 bg-ink text-mist hover:text-mist'),
  accent: cx(pill, 'px-4.5 border-0 bg-voice text-white hover:text-white'),
  secondary: cx(pill, 'px-4.5 border border-line bg-white text-ink hover:text-ink'),
  quiet: cx(pill, 'px-4 border border-line bg-transparent text-ink hover:text-ink'),
  link: 'inline-flex items-center min-h-11 border-0 bg-transparent p-0 text-ui font-semibold text-voice underline underline-offset-4 hover:text-ink',
};

export const tab = (on: boolean) => cx('min-h-11 px-4 rounded-pill text-ui font-semibold border shrink-0', on ? 'border-ink bg-ink text-white' : 'border-line bg-white text-ink');

export const page = 'mx-auto max-w-page px-4 pb-24 sm:px-10';
export const sectionTitle = 'm-0 font-display font-normal text-section';
export const muted = 'text-slate';
