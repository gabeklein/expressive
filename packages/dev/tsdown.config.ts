import { defineConfig } from 'tsdown';

export default defineConfig({
  clean: true,
  dts: { compilerOptions: { paths: {} } },
  sourcemap: true,
  outDir: 'dist',
  outExtensions: () => ({ js: '.js' }),
  entry: {
    index: 'src/index.ts',
    client: 'src/client/index.ts',
    render: 'src/render.ts',
    command: 'src/command/index.ts',
    settings: 'src/settings.ts',
    'server/index': 'src/server/index.ts',
    'server/local': 'src/server/local.ts',
    fetch: 'src/fetch.ts',
    node: 'src/node.ts',
    cli: 'src/cli.ts',
    'jsx-runtime': 'src/jsx-runtime.ts',
    'jsx-dev-runtime': 'src/jsx-dev-runtime.ts',
    'vite/index': 'src/vite/index.ts'
  },
  platform: 'node',
  noExternal: ['@expressive/rpc/http'],
  format: ['esm'],
  outputOptions: {
    exports: 'named',
    chunkFileNames: 'chunk-[name]-[hash].js'
  }
});
