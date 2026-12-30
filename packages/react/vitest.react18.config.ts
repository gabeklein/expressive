import { fileURLToPath } from 'node:url';
import { configDefaults, defineProject, mergeConfig } from 'vitest/config';

import { suite } from '../../vitest.config';

const modules = fileURLToPath(new URL('./react-18/node_modules/', import.meta.url));
const testing = fileURLToPath(import.meta.resolve('@testing-library/react'));

// The react suite runs again on React 18, installed apart in ./react-18. Tests
// of what only 19 does are marked in place (`react19`).

export default mergeConfig(suite(true), defineProject({
  resolve: {
    alias: [
      { find: /^(react(-dom)?)$/, replacement: `${modules}$1/index.js` },
      { find: /^(react(-dom)?\/[^/]+)$/, replacement: `${modules}$1.js` },
      // the ESM build, whose own react imports resolve through these aliases
      { find: /^@testing-library\/react$/, replacement: testing.replace(/index\.js$/, '@testing-library/react.esm.js') }
    ]
  },
  test: {
    name: '@expressive/react/18',
    // built-in styles need React 19
    exclude: [...configDefaults.exclude, 'src/compat/**', 'src/style.test.tsx'],
    server: { deps: { inline: [/@testing-library\/react/] } }
  }
}));
