import './storage/early';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { Shell } from './components/Shell';
import { Fixes } from './screens/Fixes';
import { Import } from './screens/Import';
import { Landing } from './screens/Landing';
import { NotFound } from './screens/NotFound';
import { Report } from './screens/Report';
import { useAudit } from './store/audit';
import { startSecurity } from './security/runtime';
import { migrateStorage } from './storage/migrate';
import './styles/app.css';

// ?demo loads the sample report (synthetic data). ?demo=reference hides the sample notice, for the
// side-by-side comparison with the reference design.
const demoParam = new URLSearchParams(location.search).get('demo');
if (demoParam !== null) useAudit.getState().loadDemo(demoParam === 'reference');

startSecurity();

/** Screens a first visit doesn't need load when opened, which keeps the first load small. */
function screen<K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) {
  return async () => ({ Component: (await load())[name] });
}

const router = createBrowserRouter([
  { path: '/card', lazy: screen(() => import('./screens/CardOnly'), 'CardOnly') },
  { path: '/social', lazy: screen(() => import('./screens/Social'), 'Social') },
  {
    element: <Shell />,
    children: [
      { path: '/', element: <Landing /> },
      { path: '/import', element: <Import /> },
      { path: '/report', element: <Report /> },
      { path: '/fixes', element: <Fixes /> },
      { path: '/share', lazy: screen(() => import('./screens/Share'), 'Share') },
      { path: '/compare', lazy: screen(() => import('./screens/Compare'), 'Compare') },
      { path: '/team', lazy: screen(() => import('./screens/Team'), 'Team') },
      { path: '/settings', lazy: screen(() => import('./screens/Settings'), 'Settings') },
      { path: '/privacy', lazy: screen(() => import('./screens/Privacy'), 'Privacy') },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

// Saved audits, keys and cached embeddings move to their new database names before anything opens them.
await migrateStorage();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
