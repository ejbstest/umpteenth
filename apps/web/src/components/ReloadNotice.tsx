import { HOSTS, needsReload } from '../security/policy';
import { effectivePolicy, policyInput, useSavedKeys } from '../security/runtime';
import { btn, cx } from '../lib/ui';
import { useAudit } from '../store/audit';
import { useSettings } from '../store/settings';
import { listWords } from '../lib/format';

/**
 * The page's security policy is fixed when it loads and can only get stricter. When a setting now
 * allows a site the page still blocks (a saved key, semantic analysis, offline mode off), this
 * says so and offers the reload that applies it.
 */
export function ReloadNotice() {
  const settings = useSettings();
  const keys = useSavedKeys((s) => s.providers);
  const hasAudit = useAudit((s) => !!s.report && !s.demo);
  const current = effectivePolicy();
  if (!current) return null;
  // Semantic analysis downloads in the worker, which the header policy and the service worker
  // govern, so it never needs the page reloaded.
  const hosts = needsReload(current, { ...policyInput(settings, keys), semantic: current.semantic });
  if (!hosts.length) return null;
  const names = [...new Set(hosts.map((h) => h.replace(/^https:\/\/(\*\.)?/, '')))];
  return (
    <div role="status" className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-panel border border-line px-4 py-3">
      <p className="m-0 max-w-prose text-ui">
        To allow {listWords(names)}, Umpteenth reloads this page; until then it stays blocked.{hasAudit && ' The audit open in this tab is cleared, so run it again after.'}
      </p>
      <button type="button" className={cx(btn.secondary, 'shrink-0')} onClick={() => location.reload()}>
        Reload now
      </button>
    </div>
  );
}
