import { defineConfig } from 'tsdown';

export default defineConfig({
  clean: true,
  dts: { compilerOptions: { paths: {} } },
  sourcemap: true,
  outDir: 'dist',
  outExtensions: () => ({ js: '.js' }),
  entry: {
    index: 'src/index.ts',
    preview: 'src/preview.tsx'
  },
  platform: 'neutral',
  external: [/^@expressive\//],
  format: ['esm']
});
