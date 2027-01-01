import { describe, expect, it } from 'vitest';

import mdx from '../vite';
import { trace, type Ranges } from './ranges';

const plugin = mdx() as any;

plugin.configResolved({ root: '/', command: 'build' });

const read = (source: string, id = '/page.mdx'): Promise<Ranges> =>
  plugin.api.expressiveRanges(source, id);

async function runs(source: string) {
  const { runs, blocks } = await read(source);

  return blocks.map(({ pieces }) =>
    pieces.flatMap(({ run, marks }) =>
      run == undefined
        ? []
        : [[runs[run]!.text, ...marks.map((x) => x.tag)].join(' | ')]
    )
  );
}

describe('ranges', () => {
  it('will find prose by block, with its formatting', async () => {
    expect(
      await runs(
        '# Title\n\nSome **bold *both*** and ~~gone~~ [link](/a) `` a`b `` ` c `.\n\n- one\n- two\n\n| a | b |\n| - | - |\n| 1 | 2 |\n'
      )
    ).toEqual([
      ['Title'],
      [
        'Some ',
        'bold  | strong',
        'both | strong | em',
        ' and ',
        'gone | del',
        ' ',
        'link | a',
        ' ',
        'a`b | code',
        ' ',
        'c | code',
        '.'
      ],
      ['one'],
      ['two'],
      ['a'],
      ['b'],
      ['1'],
      ['2']
    ]);
  });

  it("will make up a block's whole source from its pieces", async () => {
    const source =
      'A <B>c</B> {1} \\* &amp; ![i](/i.png)  \n**b `c`** [](/none) end\n\n> quoted\n> on\n\n> [!NOTE]\n> alert\n';
    const { blocks } = await read(source);

    for (const { start, end, pieces } of blocks) {
      const opened = pieces.map(({ source, marks }, i) => {
        const [last, next] = [pieces[i - 1], pieces[i + 1]];

        return (
          marks
            .filter((x) => !last?.marks.includes(x))
            .map((x) => x.open)
            .join('') +
          source +
          marks
            .filter((x) => !next?.marks.includes(x))
            .map((x) => x.close)
            .reverse()
            .join('')
        );
      });

      expect(opened.join('')).toBe(source.slice(start, end));
    }
  });

  it('will tell a component from the prose around and in it', async () => {
    const { outline, blocks, runs } = await read(
      'export const a = 1;\n\nHi <Badge>not this</Badge>.\n\n<Note type="x">\n\n  Inside.\n\n</Note>\n'
    );

    expect(runs.map((x) => x.text)).toEqual(['Hi ', '.', 'Inside.']);
    expect(blocks).toHaveLength(2);
    expect(outline.map(({ name, head }) => [name, head])).toEqual([
      ['mdxjsEsm', 'export const a = 1;'],
      ['p', undefined],
      ['Note', '<Note type="x">']
    ]);
  });

  it('will change its shape with anything but prose', async () => {
    const shape = async (source: string) => (await read(source)).shape;
    const first = await shape('One.\n\n```ts\na\n```\n\n<Note type="x" />\n');

    expect(await shape('Two.\n\n```ts\na\n```\n\n<Note type="x" />\n')).toBe(
      first
    );
    expect(
      await shape('One.\n\n```ts\nb\n```\n\n<Note type="x" />\n')
    ).not.toBe(first);
    expect(
      await shape('One.\n\n```ts\na\n```\n\n<Note type="y" />\n')
    ).not.toBe(first);
    expect(
      await shape('- One.\n\n```ts\na\n```\n\n<Note type="x" />\n')
    ).not.toBe(first);
  });

  it("will keep the source of text it can't trace", async () => {
    const { runs, blocks } = await read('One &amp;amp; two `a\nb`.\n');

    expect(runs.map((x) => x.text)).toEqual(['.']);
    expect(blocks[0]!.pieces.map((x) => x.source)).toEqual([
      'One &amp;amp; two ',
      '`a\nb`',
      '.'
    ]);
  });

  it('will tell an item from the list nested in it', async () => {
    const { outline, runs } = await read('- one **a**\n  - two\n\n{1 + 1}\n');
    const [list, expression] = outline;

    expect(runs.map((x) => x.text)).toEqual(['one ', 'a', 'two']);
    expect(list!.children[0]!.children.map((x) => x.name)).toEqual([
      'block',
      'ul'
    ]);
    expect(expression!.name).toBe('mdxFlowExpression');
  });

  it('will skip what is not a page', async () => {
    expect(await read('One.', '/page.ts')).toBeUndefined();
  });

  it('will name a run by its file and source', async () => {
    const [one, two, other] = await Promise.all([
      read('One.'),
      read('Two.'),
      read('One.', '/other.mdx')
    ]);

    expect(new Set([one.id, two.id, other.id])).toHaveLength(3);
    expect((await read('One.')).id).toBe(one.id);
  });
});

describe('trace', () => {
  it.each([
    ['a*b', 'a\\*b', [0, 1, 3, 4]],
    ['a&b', 'a&amp;b', [0, 1, 6, 7]],
    ['😀!', '&#128512;!', [0, 0, 9, 10]],
    ['a\nb', 'a\n> b', [0, 1, 4, 5]],
    ['ab', 'ac', undefined],
    ['a', 'ab', undefined]
  ])('will place %j in %j', (text, source, expected) => {
    expect(trace(text, source, 0)).toEqual(expected);
  });
});
