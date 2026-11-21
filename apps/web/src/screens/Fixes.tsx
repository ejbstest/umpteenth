import { FixesPanel } from '../components/FixesPanel';
import { useAudit } from '../store/audit';
import { NoAudit } from './NoAudit';

/** What to change, with room for every target and its character count. */
export function Fixes() {
  const { report, fixes } = useAudit();
  if (!report || !fixes) return <NoAudit />;
  return (
    <div className="pt-12 sm:pt-16">
      <FixesPanel wide fixes={fixes} report={report} onFixes={(f) => useAudit.setState({ fixes: f })} />
    </div>
  );
}
