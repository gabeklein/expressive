import { mergeConfig } from 'vitest/config';

import { suite } from '../../vitest.config';

export default mergeConfig(suite(), { test: { globalSetup: ['./test.global.ts'] } });
