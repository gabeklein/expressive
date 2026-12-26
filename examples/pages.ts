import type { ComponentType } from 'react';

import { BASE } from './tree';

export * from './tree';

export interface Source {
  name: string;
  code: string;
  lang: 'tsx' | 'ts' | 'css';
}

const apps = import.meta.glob<{ default: ComponentType }>('./pages/*/**/App.tsx');

// Raw source of every example file, eager so the code viewer reads strings
// directly and Vite hot-updates them when the real files change on disk.
const sources = import.meta.glob(['./pages/**/*.{ts,tsx,css}', '!./pages/**/*.spec.ts'], {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>;

/** The example a frame renders: its iframe's `data-example`, or `?page=<path>` standalone. */
export const loadFrame = () => {
  const page = new URLSearchParams(location.search).get('page');
  return apps[window.frameElement?.getAttribute('data-example') ?? `${BASE}${page}/App.tsx`];
};

const sortKey = (name: string) =>
  (name === 'App.tsx' ? '0' : name === 'App.css' ? '1' : '2') + name;

/** Source files that live directly in an example's directory, App-first. */
export const filesFor = (path: string): Source[] => {
  const dir = `${BASE}${path}/`;

  return Object.keys(sources)
    .filter((key) => key.startsWith(dir) && !key.slice(dir.length).includes('/'))
    .map((key) => key.slice(dir.length))
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
    .map((name) => ({
      name,
      code: sources[dir + name],
      lang: name.endsWith('.css') ? 'css' : name.endsWith('.tsx') ? 'tsx' : 'ts'
    }));
};
