import { describe, expect, it } from 'vitest';

import mdx from '../vite';
import { BLANK } from './blank';
import { restructure } from './paragraphs';
import type { Ranges } from './ranges';

const plugin = mdx() as any;

plugin.configResolved({ root: '/', command: 'build' });

const read = (source: string): Promise<Ranges> =>
  plugin.api.expressiveRanges(source, '/page.mdx');

const show = (source: string) => source.replaceAll(BLANK, '_');
const hide = (source: string) => source.replaceAll('_', BLANK);

/** Splits a page from the start of some text to the start of other text, or its end. */
async function split(shown: string, from: string, to = from) {
  const source = hide(shown);
  const page = await read(source);
  const find = (text: string) => {
    const isEnd = text.endsWith('$');
    const wanted = hide(text.replace('$', ''));
    const run = page.runs.findIndex((x) => x.text.includes(wanted));

    return {
      run,
      offset: page.runs[run]!.text.indexOf(wanted) + (isEnd ? wanted.length : 0)
    };
  };
  const { source: next, caret } = await restructure(
    { type: 'split', from: find(from), to: find(to) },
    page,
    source,
    read
  );

  return [show(next), caret.block, caret.offset];
}

async function join(shown: string, block: number) {
  const source = hide(shown);
  const { source: next, caret } = await restructure(
    { type: 'join', block },
    await read(source),
    source,
    read
  );

  return [show(next), caret.block, caret.offset];
}

describe('split', () => {
  it.each([
    ['One two.\n', 'two', 'two', 'One\n\ntwo.\n'],
    ['One two.\n', 'two.$', 'two.$', 'One two.\n\n_\n'],
    ['One two.\n', 'One', 'One', '_\n\nOne two.\n'],
    ['One two.\n', 'One$', 'One$', 'One\n\ntwo.\n'],
    ['One cut two.\n', 'cut', 'two', 'One\n\ntwo.\n'],
    [
      'One\r\n\r\ntwo three.\r\n',
      'three',
      'three',
      'One\r\n\r\ntwo\r\n\r\nthree.\r\n'
    ],
    ['A **bold word** on.\n', 'word', 'word', 'A **bold**\n\n**word** on.\n'],
    ['One # two\n', '# two', '# two', 'One\n\n\\# two\n'],
    ['In 2. two\n', '2. two', '2. two', 'In\n\n2\\. two\n'],
    ['> One two.\n', 'two', 'two', '> One\n>\n> two.\n'],
    ['## One two\n\nThree.\n', 'two', 'two', '## One\n\ntwo\n\nThree.\n'],
    ['## One two\n', 'One', 'One', '_\n\n## One two\n'],
    ['- one two\n- three\n', 'two', 'two', '- one\n- two\n- three\n'],
    ['- one\n- three\n', 'three$', 'three$', '- one\n- three\n- _\n'],
    ['1. one two\n', 'two', 'two', '1. one\n2. two\n'],
    ['- [x] one two\n', 'two', 'two', '- [x] one\n- [ ] two\n'],
    ['> [!NOTE]\n> One two.\n', 'two', 'two', '> [!NOTE]\n> One\n>\n> two.\n'],
    ['> [!NOTE]\n> One.\n', 'One', 'One', '> [!NOTE]\n> _\n>\n> One.\n'],
    ['> [!NOTE]\n> _\n', '_', '_', '> [!NOTE]\n> _\n>\n> _\n'],
    ['One  \ntwo.\n', 'two', 'two', 'One\n\ntwo.\n'],
    ['One two.\n\n```\nx\n```\n', 'two', 'two', 'One\n\ntwo.\n\n```\nx\n```\n']
  ])('will split %j at %j', async (source, from, to, expected) => {
    expect((await split(source, from, to))[0]).toBe(expected);
  });

  it('will end a list from an empty item', async () => {
    expect(await split('- one\n- _\n', '_')).toEqual(['- one\n\n_\n', 1, 0]);
    expect(await split('- one\n- _\n- two\n', '_')).toEqual([
      '- one\n\n_\n\n- two\n',
      1,
      0
    ]);
  });

  it('will start another empty paragraph', async () => {
    expect(await split('One.\n\n_\n', '_')).toEqual(['One.\n\n_\n\n_\n', 2, 0]);
  });

  it('will put the caret in the new paragraph, and say where each went', async () => {
    const source = 'One.\n\nTwo three.\n\nFour.\n';
    const page = await read(source);
    const at = { run: 1, offset: 4 };

    expect(
      await restructure({ type: 'split', from: at, to: at }, page, source, read)
    ).toMatchObject({
      block: 2,
      caret: { block: 2, offset: 0 },
      blocks: [
        [0, 0],
        [1, 2],
        [2, 3]
      ]
    });
  });

  it("will refuse where a paragraph can't start", async () => {
    await expect(split('| a b | c |\n| - | - |\n', 'b')).rejects.toThrow(
      "A new paragraph can't start here."
    );
    await expect(split('<B>one two</B>\n', 'two')).rejects.toThrow(
      "A new paragraph can't start here."
    );
    await expect(split('One <B>c</B> two.\n', 'One', 'two')).rejects.toThrow(
      "A component can't be deleted here"
    );
    await expect(split('One.\n\nTwo.\n', 'One', 'Two')).rejects.toThrow(
      'within one paragraph'
    );
  });
});

it('will refuse a page that no longer reads', async () => {
  const source = 'One two.\n';
  const page = await read(source);
  const at = { run: 0, offset: 4 };
  const broken = () => Promise.reject(new Error('broken'));

  await expect(
    restructure({ type: 'split', from: at, to: at }, page, source, broken)
  ).rejects.toThrow("A new paragraph can't start here.");
});

describe('join', () => {
  it.each([
    ['One\n\ntwo.\n', 1, 'Onetwo.\n', 3],
    ['A **bold**\n\n**word** on.\n', 1, 'A **boldword** on.\n', 6],
    ['One.\n\n_\n\nTwo.\n', 1, 'One.\n\nTwo.\n', 4],
    ['_\n\nTwo.\n', 1, 'Two.\n', 0],
    ['A **b**\n\n*c* **d**\n', 1, 'A **b***c* **d**\n', 3],
    ['- one\n- two\n', 1, '- onetwo\n', 3],
    ['> [!NOTE]\n> _\n>\n> Two.\n', 1, '> [!NOTE]\n> Two.\n', 0],
    ['One\n\n- [ ] two\n', 1, 'Onetwo\n', 3],
    ['## One\n\ntwo\n', 1, '## Onetwo\n', 3]
  ])('will join %j', async (source, block, expected, offset) => {
    expect(await join(source, block)).toEqual([expected, block - 1, offset]);
  });

  it.each([
    "One.\n\nimport X from 'x'\n\nTwo.\n",
    '## One\n\nexport const x = 1\n\nTwo\n',
    'One.\n\n[ref]: https://a.dev\n\nTwo.\n',
    '_\n\n[ref]: https://a.dev\n\nTwo.\n',
    'One.\n\n> [!NOTE]\n>\n> Two.\n',
    'One.\n\n> Two.\n',
    'One https://a.b\n\n[y](https://a.b) two\n'
  ])('will not lose what is between two paragraphs in %j', async (source) => {
    await expect(join(source, 1)).rejects.toThrow("These can't be joined");
  });

  it("will refuse what isn't side by side", async () => {
    await expect(join('One.\n', 0)).rejects.toThrow('no paragraph there');
    await expect(join('One.\n\n```\nx\n```\n\nTwo.\n', 1)).rejects.toThrow(
      "These can't be joined"
    );
    await expect(join('| a | b |\n| - | - |\n', 1)).rejects.toThrow(
      "These can't be joined"
    );
  });
});
