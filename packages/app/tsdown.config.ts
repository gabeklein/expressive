import { defineConfig } from 'tsdown';

const shared = {
  dts: { compilerOptions: { paths: {} } },
  sourcemap: true,
  outDir: 'dist'
};

export default defineConfig([
  {
    ...shared,
    clean: true,
    outExtensions: () => ({ js: '.js' }),
    entry: {
      index: 'src/index.ts',
      'jsx-runtime': 'src/jsx-runtime.ts',
      'jsx-dev-runtime': 'src/jsx-dev-runtime.ts'
    },
    format: ['esm'],
    outputOptions: {
      exports: 'named',
      chunkFileNames: 'chunk-[name]-[hash].js'
    }
  },
  {
    ...shared,
    entry: { webpack: 'src/webpack.ts', loader: 'src/loader.ts' },
    format: ['cjs'],
    outputOptions: { exports: 'named' }
  }
]);
