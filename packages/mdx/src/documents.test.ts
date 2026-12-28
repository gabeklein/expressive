import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';

import { documentsOf } from './documents';

let app = '';

afterEach(() => rmSync(app, { recursive: true }));

function write(files: Record<string, string>) {
  app = mkdtempSync(join(tmpdir(), 'documents-'));

  for (const [name, source] of Object.entries(files)) {
    mkdirSync(dirname(join(app, name)), { recursive: true });
    writeFileSync(join(app, name), source);
  }

  return documentsOf(app).map(({ file, ...document }) => document);
}

it('will name each page by its URL, leaving out partials and params', () => {
  const documents = write({
    'index.mdx': 'a',
    '(docs)/index.mdx': 'b',
    '(docs)/guides/setup.mdx': 'c',
    '(docs)/_note.mdx': 'd',
    '(docs)/_drafts/one.mdx': 'e',
    '(docs)/[id].mdx': 'f',
    '(docs)/notes.txt': 'g'
  });

  expect(documents.map(({ path }) => path).sort()).toEqual([
    '/',
    '/docs',
    '/docs/guides/setup'
  ]);
});

it("will read a page's text by heading, without its code or frontmatter", () => {
  const [{ passages }] = write({
    'page.mdx': [
      '---',
      'title: Page',
      '---',
      '',
      `import { A } from "./a";`,
      '',
      'Uses `set` and **bold** [links](/x).',
      '',
      '> [!TIP]',
      '> Aside',
      '',
      '- one',
      '- two',
      '',
      '## Set *it* up',
      '',
      '```ts',
      'hidden',
      '```',
      '',
      '| a | b |',
      '| - | - |',
      '| c | d |',
      '',
      '<Card title="x">',
      '',
      'Inside',
      '',
      '## Set it up',
      '',
      '</Card>',
      '',
      '{1 + 1}',
      ''
    ].join('\n')
  });

  expect(passages).toEqual([
    { id: '', heading: '', text: 'Uses set and bold links. Aside one two' },
    { id: 'set-it-up', heading: 'Set it up', text: 'a b c d Inside' },
    { id: 'set-it-up-1', heading: 'Set it up', text: '' }
  ]);
});
