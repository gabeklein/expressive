import { mergeConfig } from 'vitest/config';
import { suite } from '../../vitest.config';

export default mergeConfig(suite(), {
  test: {
    globalSetup: ['./test.global.ts'],
    hookTimeout: 120_000,
    coverage: { thresholds: { statements: 96, branches: 86, functions: 97, lines: 96 } }
  }
});
