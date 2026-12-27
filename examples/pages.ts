import type { Component } from '@expressive/mvc';

import { BASE } from './tree';

const apps = import.meta.glob<{ default: () => Component.Node }>(
  './pages/*/**/App.tsx'
);

/** The example a frame renders: its iframe's `data-example`, or `?page=<path>` standalone. */
export const loadFrame = () => {
  const page = new URLSearchParams(location.search).get('page');
  return apps[
    window.frameElement?.getAttribute('data-example') ??
      `${BASE}${page}/App.tsx`
  ];
};
