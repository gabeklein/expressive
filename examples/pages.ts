import type { Component } from '@expressive/mvc';

import { BASE, home } from './tree';

const apps = import.meta.glob<{ default: () => Component.Node }>(
  './pages/*/**/App.tsx'
);

const KEY = 'expressive-examples-page';

/** The example a frame renders: its iframe's `data-example`, or `?page=<path>` standalone - kept for a reload. */
export const loadFrame = () => {
  const page = new URLSearchParams(location.search).get('page');

  if (page) sessionStorage.setItem(KEY, page);

  return apps[
    window.frameElement?.getAttribute('data-example') ??
      `${BASE}${page ?? sessionStorage.getItem(KEY) ?? home}/App.tsx`
  ];
};
