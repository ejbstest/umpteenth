import { useEffect, useMemo, useState } from 'react';
import { ShareCard, type CardSize, type CardTheme, type HeadlineChoice } from '../components/ShareCard';
import { DEMO_MAX_MESSAGES } from '../lib/demo';
import { signatureTicks } from '../lib/signature';
import { useAudit } from '../store/audit';
import { DEFAULTS, useSettings } from '../store/settings';

/** The share card alone at its natural size, for screenshots and the reference comparison. */
export function CardOnly() {
  const { report, demo } = useAudit();
  const shareUrl = useSettings((s) => s.shareUrl);
  const q = new URLSearchParams(location.search);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void document.fonts.ready.then(() => setReady(true));
  }, []);
  const ticks = useMemo(() => (report ? signatureTicks(report, demo ? { maxMessages: DEMO_MAX_MESSAGES } : {}) : []), [report, demo]);
  if (!report) return <p>No audit loaded.</p>;
  const size = (q.get('size') as CardSize) ?? 'portrait';
  return (
    <div data-ready={ready ? 'true' : 'false'} style={{ width: size === 'wide' ? 1200 : 1080 }}>
      <ShareCard report={report} ticks={ticks} size={size} theme={(q.get('theme') as CardTheme) ?? 'ink'} headline={(q.get('headline') as HeadlineChoice) ?? 'count'} url={shareUrl.trim() || DEFAULTS.shareUrl} fontsReady={ready} />
    </div>
  );
}
