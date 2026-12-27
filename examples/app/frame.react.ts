import '@expressive/react';

import { createElement, Suspense, type FC } from 'react';
import { createRoot } from 'react-dom/client';

import { loadFrame } from '../pages';

const load = loadFrame();

// Standalone frames start at `/`, where one in the shell would be, so
// BrowserRouter examples see the same address either way.
history.replaceState(null, '', '/');

const { default: Example } = await load();

createRoot(document.getElementById('root')!).render(
  createElement(Suspense, null, createElement(Example as FC))
);
