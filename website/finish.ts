import {
  access,
  copyFile,
  cp,
  readFile,
  rm,
  writeFile
} from 'node:fs/promises';

import { drawCard } from './og/generate';

/** Where the host is told to look. */
const OUT = 'build/client';

await rm(OUT, { recursive: true, force: true });
await cp('dist/client', OUT, { recursive: true });

// With one of these an unknown path is a 404 - drawn by the app, from the empty shell.
await copyFile(`${OUT}/200.html`, `${OUT}/404.html`);
await writeFile(`${OUT}/brand/og.png`, await drawCard());

// A page that fails to render is only a warning to the build.
const sitemap = await readFile(`${OUT}/sitemap.xml`, 'utf8');

for (const [, path] of sitemap.matchAll(/<loc>https:\/\/[^/]+(.*?)<\/loc>/g))
  if (path != '/examples') await access(`${OUT}${path}/index.html`);
