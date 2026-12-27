import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import mdx from '@expressive/mdx/vite';
import { defineConfig } from 'vite';

import { files } from './plugins/static';
import { frame } from './plugins/frame';
import { highlighted } from '../examples/highlight';
import { remarkPlayground } from './plugins/playground';
import { readSizes, remarkSize } from './plugins/size';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const PACKAGES = at('../packages');

const manifests = readdirSync(PACKAGES).map((name) =>
  JSON.parse(readFileSync(join(PACKAGES, name, 'package.json'), 'utf8'))
);
const versions = Object.fromEntries(
  manifests
    .filter((each) => !each.private)
    .map((each) => [each.name, each.version])
);

function countTests(): number {
  return readdirSync(PACKAGES, { recursive: true, encoding: 'utf8' })
    .filter(
      (path) =>
        /\.test\.tsx?$/.test(path) && !/(^|\/)(node_modules|dist)\//.test(path)
    )
    .map((path) => readFileSync(join(PACKAGES, path), 'utf8'))
    .reduce(
      (sum, code) => sum + (code.match(/^\s*(it|test)\(/gm) ?? []).length,
      0
    );
}

export default defineConfig({
  define: {
    __VERSIONS__: JSON.stringify(versions),
    __TESTS__: countTests(),
    __SIZES__: JSON.stringify(readSizes())
  },
  optimizeDeps: { exclude: ['@expressive/ui'] },
  server: {
    port: 8080,
    allowedHosts: [
      '.trycloudflare.com',
      ...(process.env.STAGING_HOST ? [process.env.STAGING_HOST] : [])
    ]
  },
  plugins: [
    frame(),
    files(),
    highlighted(),
    mdx({ remarkPlugins: [remarkSize, remarkPlayground] })
  ],
  resolve: {
    alias: {
      '@examples': at('../examples'),
      '@common': at('../examples/common')
    },
    dedupe: [
      '@expressive/dev',
      '@expressive/dom',
      '@expressive/jsx',
      '@expressive/mvc',
      '@expressive/router',
      '@expressive/steps'
    ]
  }
});
