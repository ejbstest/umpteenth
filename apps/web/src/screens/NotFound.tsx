import { Link } from 'react-router';
import { btn } from '../lib/ui';

export function NotFound() {
  return (
    <section className="max-w-lead pt-18">
      <h1 className="m-0 font-display font-normal text-section">That page does not exist</h1>
      <p className="m-0 mt-4 text-lead text-slate">The link may be old. Your audit, if you ran one, is still here.</p>
      <Link to="/" className={`${btn.primary} mt-6`}>
        Go to the start
      </Link>
    </section>
  );
}
