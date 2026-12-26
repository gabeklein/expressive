// Shared stylesheet lives at the examples root - pull it in directly.
import styles from '@examples/global.css?raw';
import { home, leaves, tree } from '@examples/tree';

declare const __PACKAGES__: Record<string, string>;

export const GROUPS = tree;
export const EXAMPLE_LABELS = Object.fromEntries(
  leaves(GROUPS).map(({ path, label }) => [path, label])
);

const FILES = import.meta.glob(
  ['@examples/{pages,common}/**/*.{ts,tsx,css}', '!@examples/**/{index,*.spec}.ts'],
  { query: '?raw', import: 'default', eager: true }
) as Record<string, string>;

const HIGHLIGHTED = import.meta.glob(
  ['@examples/pages/**/*.{ts,tsx,css}', '!@examples/**/{index,*.spec}.ts'],
  { query: '?raw&highlight', import: 'default' }
) as Record<string, () => Promise<string>>;

/** Source of each example by slug, then file name. */
export const examples: Record<string, Record<string, string>> = {};

const common: Record<string, string> = {};
const highlighted: Record<string, () => Promise<string>> = {};

// Vite keys a glob by the literal alias or by the resolved path.
const relative = (path: string) => path.split(/[/@]examples\//).pop()!;

for (const [path, load] of Object.entries(HIGHLIGHTED))
  highlighted[relative(path)] = load;

for (const [path, code] of Object.entries(FILES)) {
  const [root, ...segments] = relative(path).split('/');
  const file = segments.pop()!;

  if (root === 'common') common[['common', ...segments, file].join('/')] = code;
  else (examples[segments.join('/')] ??= {})[file] = code;
}

/** Highlighted markup for one file, rendered at build time. */
export const highlight = (name: string, file: string) =>
  highlighted[`pages/${name}/${file}`]();

// Paths that have moved. The old URLs are cited by docs, llms.txt and the
// published skill, so they redirect to the page rather than the landing example.
export const MOVED: Record<string, string> = {
  'apps/forms': 'featured/forms',
  'apps/kanban': 'featured/kanban',
  'apps/spreadsheet': 'featured/spreadsheet',
  'apps/stopwatch': 'featured/stopwatch',
  'apps/tictactoe': 'featured/tictactoe',
  'component/dial': 'component/custom',
  'component/instances': 'component/injection'
};

// Default redirect target: the landing example the dev shell also opens with,
// falling back to the first example in tree order that has files.
export const REDIRECT =
  (home && home in examples && home) ||
  leaves(GROUPS).map((n) => n.path).find((p) => examples[p]);

// Static hosting 308s /examples/<slug> to a trailing slash; normalize so the
// slug still resolves instead of falling through to the default redirect.
export const exampleSlug = (path = '') =>
  path.replace(/^\/examples\//, '').replace(/\/+$/, '');

const ENTRY = `\
import './global.css';
import '@expressive/react';
import { createRoot } from 'react-dom/client';
import App from './App';

createRoot(document.getElementById('root')!).render(<App />);
`;

const HTML = `\
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Expressive MVC example</title>
  </head>
  <body class="example">
    <div id="root"></div>
    <script type="module" src="/index.tsx"></script>
  </body>
</html>
`;

/** A complete Vite project for an example, on the published packages. */
export function projectFor(name: string) {
  const files: Record<string, string> = {
    'index.html': HTML,
    'index.tsx': ENTRY,
    'global.css': styles,
    ...common,
  };

  for (const [file, code] of Object.entries(examples[name]))
    files[file] = code.replace(/(['"])@common(?=[/'"])/g, '$1./common');

  const dependencies: Record<string, string> = {
    react: '^19',
    'react-dom': '^19',
  };

  for (const code of Object.values(files))
    for (const [pkg] of code.matchAll(/@expressive\/[a-z-]+/g)) {
      if (!__PACKAGES__[pkg])
        throw new Error(`${pkg} is not a published package - an example cannot import it.`);

      dependencies[pkg] = __PACKAGES__[pkg];
    }

  files['package.json'] = JSON.stringify(
    {
      name: `expressive-${name.replace('/', '-')}`,
      private: true,
      type: 'module',
      scripts: { dev: 'vite' },
      dependencies,
      devDependencies: {
        '@types/react': '^19',
        '@types/react-dom': '^19',
        typescript: '^5',
        vite: '^7',
      },
    },
    null,
    2
  );
  files['tsconfig.json'] = JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        jsx: 'react-jsx',
        strict: true,
        skipLibCheck: true,
        noEmit: true,
        types: ['vite/client'],
      },
    },
    null,
    2
  );

  return files;
}
