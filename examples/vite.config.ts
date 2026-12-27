import { fileURLToPath } from 'node:url';
import { defineConfig, normalizePath, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { highlighted } from './highlight';
import inspect from '../packages/inspect/src/vite';
import domHot from '../packages/dom/src/vite';
import reactHot from '../packages/react/src/vite';

// Aliasing each `src` dir (not its index) lets prefix-rewrite resolve subpaths
// like `@expressive/mvc/observable` too.
const src = (pkg: string) =>
  fileURLToPath(new URL(`../packages/${pkg}/src`, import.meta.url));

const escape = (path: string) =>
  normalizePath(path).replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
const app = fileURLToPath(new URL('./app', import.meta.url));

// The shell and router, on the neutral JSX runtime while pages are on React's.
const OWN = new RegExp(
  `^(${escape(app)}|${escape(src('router'))})/(?!frame\\.react)`
);

type Hot = ReturnType<typeof domHot>;

/** Has a plugin transform only the files `test` picks. */
function only(plugin: Hot, test: (id: string) => boolean): Hot {
  const transform = plugin.transform as Extract<Hot['transform'], Function>;

  return {
    ...plugin,
    transform(code, id, options) {
      if (test(id)) return transform.call(this, code, id, options);
    }
  };
}

const neutral: Plugin = {
  name: 'examples:neutral',
  enforce: 'pre',
  transform(code, id) {
    if (OWN.test(id) && /\.tsx$/.test(id))
      return {
        code: `/** @jsxImportSource @expressive/jsx */ ${code}`,
        map: null
      };
  }
};

// Frames run on React, or on @expressive/dom under `--mode dom`: pages compile
// against that host's JSX runtime and `@expressive/react` resolves to it.
export default defineConfig(({ mode }) => {
  const dom = mode == 'dom';

  return {
    cacheDir: dom ? 'node_modules/.vite-dom' : undefined,
    optimizeDeps: {
      entries: [dom ? 'dom.html' : 'index.html'],
      exclude: ['@expressive/ui']
    },
    plugins: [
      highlighted(),
      inspect(),
      ...(dom
        ? [domHot()]
        : [
            neutral,
            react({ exclude: [/\/node_modules\//, OWN] }),
            only(reactHot(), (id) => !OWN.test(id)),
            only(domHot(), (id) => OWN.test(id))
          ])
    ],
    esbuild: dom
      ? { jsx: 'automatic', jsxImportSource: '@expressive/dom' }
      : undefined,
    // Dev-only: resolve workspace packages to TS source for hot-reload sans `dist`.
    resolve: {
      alias: {
        '@common': fileURLToPath(new URL('./common', import.meta.url)),
        '@expressive/inspect': src('inspect'),
        '@expressive/router': src('router'),
        '@expressive/steps': src('steps'),
        '@expressive/react': src(dom ? 'dom' : 'react'),
        '@expressive/dom': src('dom'),
        '@expressive/jsx': src('jsx'),
        '@expressive/mvc': src('mvc')
      }
    }
  };
});
