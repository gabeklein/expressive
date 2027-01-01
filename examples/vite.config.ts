import { fileURLToPath } from 'node:url';
import { defineConfig, normalizePath, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import inspect from '../packages/inspect/src/vite';
import domHot from '../packages/dom/src/vite';
import reactHot from '../packages/react/src/vite';

// Aliasing each `src` dir (not its index) lets prefix-rewrite resolve subpaths
// like `@expressive/mvc/observable` too.
const src = (pkg: string) =>
  fileURLToPath(new URL(`../packages/${pkg}/src`, import.meta.url));

// The router is written for the neutral JSX runtime, where pages are on React's.
const ROUTER = normalizePath(src('url'));

const neutral: Plugin = {
  name: 'examples:neutral',
  enforce: 'pre',
  transform(code, id) {
    if (id.startsWith(ROUTER) && id.endsWith('.tsx'))
      return {
        code: `/** @jsxImportSource @expressive/jsx */ ${code}`,
        map: null
      };
  }
};

// Pages run on React, or on @expressive/dom under `--mode dom`: they compile
// against that host's JSX runtime and `@expressive/react` resolves to it.
export default defineConfig(({ mode }) => {
  const dom = mode == 'dom';

  return {
    cacheDir: dom ? 'node_modules/.vite-dom' : undefined,
    plugins: [
      inspect(),
      ...(dom ? [domHot()] : [neutral, react(), reactHot()])
    ],
    esbuild: dom
      ? { jsx: 'automatic', jsxImportSource: '@expressive/dom' }
      : undefined,
    // Dev-only: resolve workspace packages to TS source for hot-reload sans `dist`.
    resolve: {
      alias: {
        '@common': fileURLToPath(new URL('./common', import.meta.url)),
        '@expressive/inspect': src('inspect'),
        '@expressive/url': src('url'),
        '@expressive/steps': src('steps'),
        '@expressive/react': src(dom ? 'dom' : 'react'),
        '@expressive/dom': src('dom'),
        '@expressive/jsx': src('jsx'),
        '@expressive/mvc': src('mvc')
      }
    }
  };
});
