import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';

import { suite } from '../../vitest.config';

export default mergeConfig(suite(true), defineConfig({
  test: {
    name: '@expressive/react',
    exclude: [...configDefaults.exclude, 'src/compat/**'],
    projects: [{ extends: true }, './vitest.compat.config.ts', './vitest.react18.config.ts']
  }
}));
