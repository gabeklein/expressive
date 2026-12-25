import { mergeConfig } from 'vitest/config';
import { suite } from '../../vitest.config';

export default mergeConfig(suite(), {
  test: {
    coverage: {
      thresholds: { statements: 98, branches: 95, functions: 94, lines: 98 }
    }
  }
});
