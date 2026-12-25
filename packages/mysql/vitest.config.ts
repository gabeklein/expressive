import { mergeConfig } from 'vitest/config';
import { suite } from '../../vitest.config';

export default mergeConfig(suite(), {
  test: {
    coverage: { thresholds: { statements: 96, branches: 91, functions: 94, lines: 97 } }
  }
});
