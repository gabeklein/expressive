import { expect, it } from 'vitest';

import mdx from '../vite';
import { BLANK } from './blank';
import { insert, type Kind } from './insert';
import type { Ranges } from './ranges';

const plugin = mdx() as any;

plugin.configResolved({ root: '/', command: 'build' });

const read = (source: string): Promise<Ranges> =>
  plugin.api.expressiveRanges(source, '/page.mdx');

const show = (source: string) => source.replaceAll(BLANK, '_');

/** Adds a block after the one some text is in, or at the end. */
async function add(
  kind: Kind,
  shown: string,
  after?: string,
  code: { text?: string; lang?: string } = {}
) {
  const source = shown.replaceAll('_', BLANK);
  const page = await read(source);
  const run = page.runs.findIndex((x) => show(x.text).includes(after!));
  const block = page.blocks.findIndex((x) =>
    x.pieces.some((y) => y.run == run)
  );
  const { source: next, ...rest } = await insert(
    {
      type: 'insert',
      kind,
      after: after == undefined ? undefined : block,
      ...code
    },
    page,
    source,
    read
  );

  return { ...rest, source: show(next) };
}

const TABLE =
  '| Name | Description |\n| --- | --- |\n| First | What it is |\n| Second | What it is |';

it.each<[Kind, string, string | undefined, string]>([
  ['p', 'One.\n\nTwo.\n', 'One', 'One.\n\n_\n\nTwo.\n'],
  ['h2', 'One.\n', 'One', 'One.\n\n## _\n'],
  ['h3', '## One\nTwo.\n', 'One', '## One\n\n### _\n\nTwo.\n'],
  ['ul', 'One.', 'One', 'One.\n\n- _'],
  ['ul', '- One\n- Two\n', 'One', '- One\n- Two\n\n* _\n'],
  ['ol', '1. One\n\nTwo.\n', 'One', '1. One\n\n1) _\n\nTwo.\n'],
  ['quote', '> One\n>\n> Two\n', 'One', '> One\n>\n> Two\n\n> _\n'],
  ['note', 'One.\r\n', 'One', 'One.\r\n\r\n> [!NOTE]\r\n> Worth knowing.\r\n'],
  ['table', '- One\n  - Two\n', 'Two', `- One\n  - Two\n\n${TABLE}\n`],
  ['p', `${TABLE}\n`, 'First', `${TABLE}\n\n_\n`],
  ['hr', 'One.\n', 'One', 'One.\n\n---\n\n_\n'],
  ['h2', 'One.\n\n_\n\nTwo.\n', '_', 'One.\n\n## _\n\nTwo.\n'],
  ['ul', '- One\n- _\n', '_', '- One\n- _\n\n* _\n'],
  [
    'p',
    '<Note>\n  One.\n</Note>\n',
    'One',
    '<Note>\n  One.\n\n  _\n\n</Note>\n'
  ],
  ['p', '<Note>One.</Note>\n', 'One', '<Note>One.</Note>\n\n_\n'],
  ['p', '<Note>_</Note>\n', '_', '<Note>_</Note>\n\n_\n'],
  ['p', '<h2 id="a">_</h2>\n', '_', '<h2 id="a">_</h2>\n\n_\n'],
  ['p', '## _\n', '_', '_\n'],
  ['ul', '- One\n\n* Two\n', 'One', '- One\n\n+ _\n\n* Two\n'],
  ['p', '<Tabs>\nOne.\n</Tabs>\n', 'One', '<Tabs>\nOne.\n</Tabs>\n\n_\n'],
  ['code', 'One.\r\n', 'One', 'One.\r\n\r\n```\r\n\r\n```\r\n\r\n_\r\n'],
  [
    'p',
    '<Cards>\n<Card title="A" href="/">One.</Card>\n</Cards>\n',
    'One',
    '<Cards>\n<Card title="A" href="/">One.</Card>\n</Cards>\n\n_\n'
  ],
  ['p', 'One.\n\n```\nx\n```\n', undefined, 'One.\n\n```\nx\n```\n\n_\n'],
  ['p', '', undefined, '_'],
  ['p', '---\ntitle: One\n---\n', undefined, '---\ntitle: One\n---\n\n_\n']
])('will add %s to %j after %j', async (kind, source, after, expected) => {
  expect((await add(kind, source, after)).source).toBe(expected);
});

it('will add steps', async () => {
  const { source } = await add('steps', '<Note>\n  One.\n</Note>\n', 'One');

  expect(source).toContain('  One.\n\n  <Steps>\n\n  ### First step\n\n  What');
});

it('will add code as it is', async () => {
  const code = { text: 'a\r\n\n  ```b```\n', lang: 'ts' };

  expect(
    (await add('code', '<Note>\n  One.\n</Note>\n', 'One', code)).source
  ).toBe(
    '<Note>\n  One.\n\n  ````ts\n  a\n\n    ```b```\n  ````\n\n  _\n\n</Note>\n'
  );
  expect((await add('code', 'One.\n', 'One')).source).toBe(
    'One.\n\n```\n\n```\n\n_\n'
  );
  await expect(add('code', 'One.', 'One', { lang: 'ts\n```' })).rejects.toThrow(
    'name of a language'
  );
});

it('will select what stands in for text, and say where the rest went', async () => {
  expect(await add('table', 'One.\n\nTwo.\n', 'One')).toMatchObject({
    block: 1,
    caret: { block: 1, offset: 0, to: 4 },
    blocks: [
      [0, 0],
      [1, 7]
    ]
  });
  expect(await add('h2', 'One.\n\n_\n\nTwo.\n', '_')).toMatchObject({
    caret: { block: 1, offset: 0, to: 0 },
    blocks: [
      [0, 0],
      [2, 2]
    ]
  });
});

it('will follow blocks a footnote is shown after', async () => {
  const source = 'One.[^1]\n\n[^1]: Note.\n\nTwo.\n\nThree.\n';

  expect(await add('p', source, 'Two')).toMatchObject({
    caret: { block: 2 },
    blocks: [
      [0, 0],
      [1, 1],
      [2, 3],
      [3, 4]
    ]
  });
});

it.each([
  ['the rest', 'Two', 'Too'],
  ['the block', 'Worth', 'Wroth']
])('will not add a block if %s reads differently', async (_, from, to) => {
  const source = 'One.\n\nTwo.\n';
  const misread = (x: string) =>
    read(x.startsWith('One') ? x.replace(from, to) : x);

  await expect(
    insert(
      { type: 'insert', kind: 'note', after: 0 },
      await read(source),
      source,
      misread
    )
  ).rejects.toThrow("can't go here");
});

it('will not add a block where it would change another', async () => {
  await expect(add('p', 'One.\n', 'nothing')).rejects.toThrow("can't go here");
  await expect(add('p', '```\nx\n', undefined)).rejects.toThrow(
    "can't go here"
  );
  await expect(
    insert({ type: 'insert', kind: 'p' }, await read('One.'), 'One.', () =>
      Promise.reject(new Error('no'))
    )
  ).rejects.toThrow("can't go here");
});
