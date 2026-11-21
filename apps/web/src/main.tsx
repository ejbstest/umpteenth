import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { Shell } from './components/Shell';
import { CardOnly } from './screens/CardOnly';
import { Compare } from './screens/Compare';
import { Team } from './screens/Team';
import { Fixes } from './screens/Fixes';
import { Import } from './screens/Import';
import { Landing } from './screens/Landing';
import { NotFound } from './screens/NotFound';
import { Privacy } from './screens/Privacy';
import { Report } from './screens/Report';
import { Settings } from './screens/Settings';
import { Share } from './screens/Share';
import { useAudit } from './store/audit';
import './styles/app.css';

// ?demo loads the sample report (synthetic data). ?demo=reference hides the sample notice, for the
// side-by-side comparison with the reference design.
const demoParam = new URLSearchParams(location.search).get('demo');
if (demoParam !== null) useAudit.getState().loadDemo(demoParam === 'reference');

const router = createBrowserRouter([
  { path: '/card', element: <CardOnly /> },
  {
    element: <Shell />,
    children: [
      { path: '/', element: <Landing /> },
      { path: '/import', element: <Import /> },
      { path: '/report', element: <Report /> },
      { path: '/fixes', element: <Fixes /> },
      { path: '/share', element: <Share /> },
      { path: '/compare', element: <Compare /> },
      { path: '/team', element: <Team /> },
      { path: '/settings', element: <Settings /> },
      { path: '/privacy', element: <Privacy /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
