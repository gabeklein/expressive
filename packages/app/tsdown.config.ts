import { defineConfig } from 'tsdown';

export default defineConfig({
  clean: true,
  dts: { compilerOptions: { paths: {} } },
  sourcemap: true,
  outDir: 'dist',
  outExtensions: () => ({ js: '.js' }),
  entry: {
    index: 'src/index.ts',
    client: 'src/client.ts',
    config: 'src/config.ts',
    server: 'src/server.ts',
    fetch: 'src/fetch.ts',
    nativescript: 'src/nativescript.ts',
    node: 'src/node.ts',
    cli: 'src/cli.ts',
    reader: 'src/reader.ts',
    'jsx-runtime': 'src/jsx-runtime.ts',
    'jsx-dev-runtime': 'src/jsx-dev-runtime.ts',
    vite: 'src/vite.ts'
  },
  platform: 'node',
  format: ['esm'],
  outputOptions: {
    exports: 'named',
    chunkFileNames: 'chunk-[name]-[hash].js'
  }
});
