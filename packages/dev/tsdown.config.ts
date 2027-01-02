import { defineConfig } from 'tsdown';

export default defineConfig({
  clean: true,
  dts: { compilerOptions: { paths: {} } },
  sourcemap: true,
  outDir: 'dist',
  outExtensions: () => ({ js: '.js' }),
  entry: {
    index: 'src/index.ts',
    command: 'src/command/index.ts',
    settings: 'src/settings.ts',
    'server/index': 'src/server/index.ts',
    'server/local': 'src/server/local.ts',
    fetch: 'src/fetch.ts',
    node: 'src/node.ts',
    openapi: 'src/openapi.ts',
    cli: 'src/cli.ts',
    'vite/index': 'src/vite/index.ts'
  },
  platform: 'node',
  noExternal: ['@expressive/rpc/http', '@expressive/dom/vite'],
  format: ['esm'],
  outputOptions: {
    exports: 'named',
    chunkFileNames: 'chunk-[name]-[hash].js'
  }
});
