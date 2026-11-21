import { Link, useNavigate } from 'react-router';
import { btn } from '../lib/ui';
import { useAudit } from '../store/audit';

/** What a report screen shows before any audit: what to do next. */
export function NoAudit() {
  const navigate = useNavigate();
  const loadDemo = useAudit((s) => s.loadDemo);
  return (
    <section className="max-w-lead pt-18">
      <h1 className="m-0 font-display font-normal text-section">No audit yet</h1>
      <p className="m-0 mt-4 text-lead text-slate">Drop in an export from ChatGPT, Claude, Claude Code or Codex to see your report. It takes about a minute, and your files stay in this browser.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link to="/import" className={btn.primary}>
          Choose your export
        </Link>
        <button
          type="button"
          className={btn.secondary}
          onClick={() => {
            loadDemo();
            navigate('/report');
          }}
        >
          See a sample report
        </button>
      </div>
    </section>
  );
}
