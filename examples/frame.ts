import '@expressive/inspect/install';

import { loadFrame } from './pages';

const load = loadFrame();

// Routing examples expect to start at `/`, as they would in an app of their own.
history.replaceState(null, '', '/');

const { default: Example } = await load();
const host: any = await import('@expressive/react');
const root = document.getElementById('root')!;

// Untyped above because it is @expressive/dom in this mode, whose JSX types can't join React's.
if (import.meta.env.MODE == 'dom')
  host.render(host.createElement(Example, null), root);
else {
  const { createElement, Suspense } = await import('react');
  const { createRoot } = await import('react-dom/client');

  createRoot(root).render(
    createElement(Suspense, null, createElement(Example as () => any))
  );
}
