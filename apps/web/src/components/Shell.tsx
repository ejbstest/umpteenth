import { useEffect } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { useAudit } from '../store/audit';
import { useToast } from '../store/toast';
import { btn, page } from '../lib/ui';
import { ReloadNotice } from './ReloadNotice';

export function PrivacyPill() {
  return (
    <Link to="/privacy" className="flex min-h-11 items-center gap-2 rounded-pill border border-line px-3.5 text-ui text-ink no-underline hover:text-ink">
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 8.5l3 3 7-7" fill="none" stroke="var(--color-length)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Your files stay in this browser
    </Link>
  );
}

/** Scrolls to the newsletter sign-up on the landing page and focuses its email box. */
export function showNotes() {
  const el = document.getElementById('notes');
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  el.querySelector<HTMLInputElement>('input[type=email]')?.focus({ preventScroll: true });
}

export function Header() {
  const navigate = useNavigate();
  const location = useLocation();
  const reset = useAudit((s) => s.reset);
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 pt-7">
      <Link to="/" className="font-display text-logo text-ink no-underline hover:text-ink">
        Umpteenth
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <Link
          to={{ pathname: '/', hash: '#notes' }}
          className={btn.accent}
          onClick={(e) => {
            // Already on the landing page: scroll there and put the cursor in the email box.
            if (location.pathname !== '/') return;
            e.preventDefault();
            showNotes();
          }}
        >
          Free AI newsletter
        </Link>
        <PrivacyPill />
        <button
          type="button"
          className={btn.primary}
          onClick={() => {
            reset();
            navigate('/import');
          }}
        >
          Start a new audit
        </button>
      </div>
    </header>
  );
}

const FOOTER_LINKS: [string, string][] = [
  ['/compare', 'Compare audits'],
  ['/team', 'Team audit'],
  ['/settings', 'Settings'],
  ['/privacy', 'Privacy'],
];

function Footer() {
  return (
    <footer className="mt-24 border-t border-line pb-10 pt-4">
      <nav aria-label="More">
        <ul className="m-0 flex list-none flex-wrap gap-x-6 p-0">
          {FOOTER_LINKS.map(([to, label]) => (
            <li key={to}>
              <Link to={to} className="inline-flex min-h-11 items-center text-ui text-slate no-underline hover:text-ink hover:underline">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}

function Toast() {
  const { message, clear } = useToast();
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(clear, 4000);
    return () => clearTimeout(t);
  }, [message, clear]);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      {message && <p className="m-0 rounded-pill bg-ink px-5 py-3 text-ui font-semibold text-mist">{message}</p>}
    </div>
  );
}

export function Shell() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-pill focus:bg-ink focus:px-4 focus:py-3 focus:text-mist">
        Skip to content
      </a>
      <div className={page}>
        <Header />
        <ReloadNotice />
        <main id="main" tabIndex={-1} className="outline-none">
          <Outlet />
        </main>
        <Footer />
      </div>
      <Toast />
    </>
  );
}
