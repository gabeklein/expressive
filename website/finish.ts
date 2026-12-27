import { copyFile, cp, rm, writeFile } from 'node:fs/promises';

import { drawCard } from './og/generate';

/** Where the host is told to look. */
const OUT = 'build/client';

await rm(OUT, { recursive: true, force: true });
await cp('dist/client', OUT, { recursive: true });

// With one of these an unknown path is a 404 - drawn by the app, from the empty shell.
await copyFile(`${OUT}/200.html`, `${OUT}/404.html`);
await writeFile(`${OUT}/brand/og.png`, await drawCard());
