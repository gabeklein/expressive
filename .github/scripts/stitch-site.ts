import { cp } from 'node:fs/promises';

/** Puts the docs build under `/docs` of the site's. A static host answers an unknown path there with its `404.html`. */
const from = 'docs/dist/client';
const into = 'website/build/client';

for (const dir of ['docs', 'docs-assets'])
  await cp(`${from}/${dir}`, `${into}/${dir}`, { recursive: true });

await cp(`${from}/200.html`, `${into}/docs/404.html`);
