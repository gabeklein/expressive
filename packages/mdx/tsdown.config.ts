import { defineConfig } from 'tsdown';

export default defineConfig({
  clean: true,
  dts: { compilerOptions: { paths: {} } },
  sourcemap: true,
  unbundle: true,
  outDir: 'dist',
  outExtensions: () => ({ js: '.js' }),
  entry: {
    index: 'src/index.ts',
    vite: 'src/vite.ts',
    edit: 'src/edit.ts',
    'edit/client': 'src/edit/client.tsx'
  },
  platform: 'neutral',
  external: [/^node:/, /^virtual:/],
  format: ['esm'],
  outputOptions: {
    exports: 'named',
    chunkFileNames: 'chunk-[name]-[hash].js'
  }
});
