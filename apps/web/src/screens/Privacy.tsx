import { cx, sectionTitle } from '../lib/ui';
import { useSettings } from '../store/settings';
import { useToast } from '../store/toast';

const HOSTS: [string, string][] = [
  ['Nothing', 'when you import, audit, read the report, copy fixes or make a share card.'],
  ['huggingface.co', 'only if you turn on semantic analysis, to download the model once.'],
  ['huggingface.co and raw.githubusercontent.com', 'only if you choose a local model for wording polish, to download it once.'],
  ['api.anthropic.com, api.openai.com or generativelanguage.googleapis.com', 'only when you press Send in a polish preview, with your own key.'],
];

export function Privacy() {
  const { offline, update } = useSettings();
  const toast = useToast((t) => t.show);
  return (
    <div className="pt-12 sm:pt-18">
      <h1 className="m-0 max-w-headline font-display text-display-sm font-normal sm:text-display">Your files stay in this browser</h1>
      <p className="m-0 mt-6 max-w-lead text-lead text-slate">Umpteenth has no server and no account. Your export is read by code running in this tab, and nothing you import is uploaded. If you sign up for Umpteenth Notes, the email address you type is sent to this site, and nothing else with it.</p>

      <div className="mt-14 flex flex-wrap items-start gap-14">
        <section aria-labelledby="verify-title" className="min-w-0 flex-1 basis-130">
          <h2 id="verify-title" className={cx(sectionTitle, 'mb-5')}>
            Check it yourself
          </h2>
          <ol className="m-0 flex flex-col gap-4 pl-6 text-body">
            <li>Open your browser’s developer tools (F12, or Command-Option-I on a Mac) and choose the Network tab.</li>
            <li>Tick “Preserve log” and clear the list.</li>
            <li>Drop your export and run an audit.</li>
            <li>Look at every request in the list. Each one goes to this site, for the app’s own files. None carries your conversations.</li>
            <li>For a stricter test, turn on airplane mode or disconnect, then run an audit: it works the same.</li>
          </ol>
          <h2 className={cx(sectionTitle, 'mb-5 mt-14 text-subsection')}>What Umpteenth contacts, and when</h2>
          <ul className="m-0 list-none border-t border-line p-0">
            {HOSTS.map(([host, when]) => (
              <li key={host} className="border-b border-line py-3 text-body">
                <span className="font-semibold">{host}</span> {when}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="offline-title" className="min-w-0 flex-1 basis-110 rounded-panel bg-white p-6 sm:p-8">
          <h2 id="offline-title" className={cx(sectionTitle, 'text-subsection')}>
            Offline mode
          </h2>
          <p className="m-0 mt-2 text-body text-slate">Blocks every request to another site, even ones you turned on. Model downloads and polish requests stop with a clear message.</p>
          <label className="mt-5 flex min-h-11 cursor-pointer items-center gap-3 text-body">
            <input
              type="checkbox"
              checked={offline}
              onChange={(e) => {
                update({ offline: e.target.checked });
                toast(e.target.checked ? 'Offline mode on' : 'Offline mode off');
              }}
              className="h-5 w-5 accent-voice"
            />
            Block all requests to other sites
          </label>
          <p className="m-0 mt-4 text-ui">{offline ? 'Offline mode is on.' : 'Offline mode is off.'}</p>
        </section>
      </div>
    </div>
  );
}
