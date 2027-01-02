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
    render: 'src/render.ts',
    server: 'src/server.ts',
    fetch: 'src/fetch.ts',
    node: 'src/node.ts',
    openapi: 'src/openapi.ts',
    cli: 'src/cli.ts',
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
