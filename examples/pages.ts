import type { Component } from '@expressive/mvc';

import { home, leaves, tree } from './tree';

const apps = import.meta.glob<{ default: () => Component.Node }>([
  './pages/*/**/App.tsx',
  '../packages/*/examples/*/*/App.tsx'
]);

const KEY = 'expressive-examples-page';

/** The example a frame renders: `?page=<path>`, kept for a reload. */
export const loadFrame = () => {
  const page = new URLSearchParams(location.search).get('page');

  if (page) sessionStorage.setItem(KEY, page);

  const shown = page ?? sessionStorage.getItem(KEY) ?? home;

  return apps[leaves(tree).find(({ path }) => path == shown)!.file!];
};
