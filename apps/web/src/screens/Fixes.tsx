import { FixesPanel } from '../components/FixesPanel';
import { NotesSignup } from '../components/NotesSignup';
import { useAudit } from '../store/audit';
import { NoAudit } from './NoAudit';

/** What to change, with room for every target and its character count. */
export function Fixes() {
  const { report, fixes } = useAudit();
  if (!report || !fixes) return <NoAudit />;
  return (
    <div className="pt-12 sm:pt-16">
      <FixesPanel wide fixes={fixes} report={report} onFixes={(f) => useAudit.setState({ fixes: f })} />
      <div className="mt-12 max-w-prose">
        <NotesSignup source="fixes" pattern={report.types.find((t) => t.count > 0)} />
      </div>
    </div>
  );
}
