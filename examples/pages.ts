import type { Component } from '@expressive/mvc';

import { BASE, home } from './tree';

const apps = import.meta.glob<{ default: () => Component.Node }>(
  './pages/*/**/App.tsx'
);

const KEY = 'expressive-examples-page';

/** The example a frame renders: `?page=<path>`, kept for a reload. */
export const loadFrame = () => {
  const page = new URLSearchParams(location.search).get('page');

  if (page) sessionStorage.setItem(KEY, page);

  return apps[`${BASE}${page ?? sessionStorage.getItem(KEY) ?? home}/App.tsx`];
};
