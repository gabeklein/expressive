import { mergeConfig } from 'vitest/config';

import { suite } from '../../vitest.config';

const DOCUMENTS = 'virtual:expressive-mdx/documents';

export default mergeConfig(suite(), {
  plugins: [
    {
      name: 'documents',
      resolveId: (id: string) => (id == DOCUMENTS ? id : undefined),
      load: (id: string) => (id == DOCUMENTS ? 'export default []' : undefined)
    }
  ]
});
