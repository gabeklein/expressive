import { describe, expect, it } from 'vitest';

import mdx from '../vite';
import { BLANK } from './blank';
import { address, apply, type Op, type Point, type Tag } from './markdown';
import type { Ranges } from './ranges';

const plugin = mdx() as any;

plugin.configResolved({ root: '/', command: 'build' });

const read = (source: string): Promise<Ranges> =>
  plugin.api.expressiveRanges(source, '/page.mdx');

/** Where some text begins in a page, or ends. */
function find({ runs }: Ranges, text: string, atEnd = false): Point {
  const run = runs.findIndex((x) => x.text.includes(text));

  return {
    run,
    offset: runs[run]!.text.indexOf(text) + (atEnd ? text.length : 0)
  };
}

async function edit(source: string, op: (page: Ranges) => Op) {
  const page = await read(source);

  return (await apply(op(page) as any, page, source, read)).source;
}

const format = (
  source: string,
  tag: Tag,
  from: string,
  to = from,
  href?: string
) =>
  edit(source, (page) => ({
    type: 'format',
    tag,
    href,
    from: find(page, from),
    to: find(page, to, true)
  }));

const replace = (source: string, from: string, to: string, text: string) =>
  edit(source, (page) => ({
    type: 'replace',
    text,
    from: find(page, from),
    to: find(page, to, true)
  }));

const type = (source: string, old: string, text: string) =>
  edit(source, (page) => ({ type: 'text', run: find(page, old).run, text }));

describe('typing', () => {
  it.each([
    ['One two.\n', 'One two.', 'One, two.', 'One, two.\n'],
    [
      'Keep \\* and &amp; it.\n',
      'Keep',
      'Keep * and & it all.',
      'Keep \\* and &amp; it all.\n'
    ],
    ['A **bold** word.\n', 'bold', 'bolder', 'A **bolder** word.\n'],
    ['Say it.\n', 'Say it.', 'Say <b> {x}.', 'Say \\<b\\> \\{x\\}.\n'],
    ['Say it.\n', 'Say it.', '# Say it.', '\\# Say it.\n'],
    ['One.\n', 'One.', '1.', '1\\.\n'],
    ['Say it.\n', 'Say it.', '- it.', '\\- it.\n'],
    ['Use `code`.\n', 'code', 'a * b', 'Use `a * b`.\n'],
    ['Say it.\n', 'Say it.', 'Say it. ', 'Say it.\n'],
    ['| a | b |\n| - | - |\n', 'a', 'x | y', '| x \\| y | b |\n| - | - |\n'],
    ['Gone.\n', 'Gone.', '', `${BLANK}\n`],
    ['> [!NOTE]\n> Gone.\n', 'Gone.', '', `> [!NOTE]\n> ${BLANK}\n`],
    [
      'Hello.\n',
      'Hello.',
      'See https://a.dev/b_c, www.a.dev or me@a.dev now.',
      'See https://a.dev/b_c, www.a.dev or me@a.dev now.\n'
    ],
    [
      'See https://a.dev/b now.\n',
      'https://a.dev/b',
      'https://a.dev/c',
      'See https://a.dev/c now.\n'
    ]
  ])('will write into %j', async (source, old, text, expected) => {
    expect(await type(source, old, text)).toBe(expected);
  });

  it("will refuse text Markdown can't hold", async () => {
    const refused = "Markdown can't hold this text here.";

    await expect(type('Use `code`.\n', 'code', 'a ` b')).rejects.toThrow(
      refused
    );
    await expect(type('Say it.\n', 'Say it.', 'import it.')).rejects.toThrow(
      refused
    );
  });
});

describe('replacing', () => {
  it.each([
    ['A **bold** word here.\n', 'A ', 'bold', 'The', 'The word here.\n'],
    ['A **bold** word here.\n', 'old', ' word', 'ig', 'A **big** here.\n'],
    ['All of it.\n', 'All', 'it.', '', `${BLANK}\n`]
  ])('will change %j', async (source, from, to, text, expected) => {
    expect(await replace(source, from, to, text)).toBe(expected);
  });

  it.each([
    ['A **bold word** on.\n', 'bold', 'bold', '', 'A  **word** on.\n'],
    ['| Hi <B>c</B> |\n| - |\n', 'Hi ', 'Hi ', '', '| <B>c</B> |\n| - |\n'],
    ['> One\n> two three.\n', 'three', 'three', '3', '> One\n> two 3.\n'],
    ['> [!NOTE]\n> One two.\n', 'two', 'two', '2', '> [!NOTE]\n> One 2.\n'],
    ['[a](/x)[b](/x) c.\n', 'c', 'c', 'd', '[a](/x)[b](/x) d.\n']
  ])('will leave the rest of %j', async (source, from, to, text, expected) => {
    expect(await replace(source, from, to, text)).toBe(expected);
  });

  it.each([
    ['Hello **big** world.\n', 'Hello', 'Hello', '**big** world.\n'],
    ['Hello **big** world\n', 'world', 'world', 'Hello **big**\n'],
    ['Hello **big** world\n', 'big', 'world', 'Hello\n'],
    [
      '> [!NOTE]\n> Hello **big**\n',
      'Hello',
      'Hello',
      '> [!NOTE]\n> **big**\n'
    ],
    ['One\\\ntwo\n', 'two', 'two', 'One\n']
  ])(
    'will leave no space at the ends of %j',
    async (source, from, to, expected) => {
      expect(await replace(source, from, to, '')).toBe(expected);
    }
  );

  it('will not reach past the runs it names, nor go backwards', async () => {
    const source = 'abc **def** ghi\n';
    const at = (from: number, to: number) =>
      edit(source, () => ({
        type: 'replace',
        from: { run: 0, offset: from },
        to: { run: 0, offset: to },
        text: 'X'
      }));

    expect(await at(-3, 99)).toBe('X**def** ghi\n');
    await expect(at(NaN, 1)).rejects.toThrow('back to front');
    await expect(at(3, 1)).rejects.toThrow('back to front');
  });

  it('will type at the end of a run', async () => {
    const source = 'A **bold**\n';

    expect(
      await edit(source, (page) => {
        const at = find(page, 'bold', true);
        return { type: 'replace', from: at, to: at, text: 'er' };
      })
    ).toBe('A **bolder**\n');
  });

  it('will not delete a component, nor reach another paragraph', async () => {
    await expect(replace('A <B>c</B> d.\n', 'A', 'd', '')).rejects.toThrow(
      "A component can't be deleted here"
    );
    await expect(replace('One.\n\nTwo.\n', 'One', 'Two', '')).rejects.toThrow(
      'within one paragraph'
    );
  });
});

describe('formatting', () => {
  it.each<[string, Tag, string, string, string | undefined, string]>([
    [
      'Some words here.\n',
      'strong',
      'words',
      'words',
      undefined,
      'Some **words** here.\n'
    ],
    [
      'Some words here.\n',
      'strong',
      ' words ',
      ' words ',
      undefined,
      'Some **words** here.\n'
    ],
    [
      'Some **words** here.\n',
      'strong',
      'words',
      'words',
      undefined,
      'Some words here.\n'
    ],
    [
      'Some **big words** here.\n',
      'strong',
      'words',
      'words',
      undefined,
      'Some **big** words here.\n'
    ],
    [
      'Some **big**ger.\n',
      'strong',
      'ger',
      'ger',
      undefined,
      'Some **bigger**.\n'
    ],
    [
      'foo [link text](/u) bar\n',
      'strong',
      'foo',
      'link',
      undefined,
      '**foo** [**link** text](/u) bar\n'
    ],
    [
      'foo [link text](/u) bar\n',
      'strong',
      'text',
      'bar',
      undefined,
      'foo [link **text**](/u) **bar**\n'
    ],
    [
      '**foo [link text](/u)**\n',
      'strong',
      'text',
      'text',
      undefined,
      '**foo** [**link** text](/u)\n'
    ],
    [
      '**Go https://a.dev now**\n',
      'strong',
      'Go',
      'now',
      undefined,
      'Go https://a.dev now\n'
    ],
    ['Say **b***c* d.\n', 'strong', 'c', 'c', undefined, 'Say **b*c*** d.\n'],
    [
      'Some **big** words.\n',
      'strong',
      ' words',
      ' words',
      undefined,
      'Some **big** **words**.\n'
    ],
    [
      'Some *big* words.\n',
      'strong',
      'Some',
      'words',
      undefined,
      '**Some *big* words**.\n'
    ],
    ['A **b** c.\n', 'em', 'b', 'c', undefined, 'A ***b** c*.\n'],
    ['Some words.\n', 'del', 'words', 'words', undefined, 'Some ~~words~~.\n'],
    [
      'Some \\* \\` b words.\n',
      'code',
      '* ` b',
      '* ` b',
      undefined,
      'Some ``* ` b`` words.\n'
    ],
    ['Some `a*b` c*.\n', 'code', 'a*b', 'a*b', undefined, 'Some a\\*b c*.\n'],
    ['Some words.\n', 'a', 'words', 'words', '/a b', 'Some [words](/a%20b).\n'],
    ['Some [words](/a).\n', 'a', 'words', 'words', '/b', 'Some [words](/b).\n'],
    ['Some [words](/a).\n', 'a', 'words', 'words', undefined, 'Some words.\n'],
    [
      'Some [words](/%E0).\n',
      'em',
      'words',
      'words',
      undefined,
      'Some [*words*](/%E0).\n'
    ]
  ])(
    'will change %j with %s',
    async (source, tag, from, to, href, expected) => {
      expect(await format(source, tag, from, to, href)).toBe(expected);
    }
  );

  it("will refuse what can't be formatted", async () => {
    await expect(format('A  b.\n', 'strong', ' ')).rejects.toThrow(
      'Select some text'
    );
    await expect(format('A <B>c</B> d.\n', 'code', 'A', 'd')).rejects.toThrow(
      "A component can't go in code."
    );
    await expect(
      format('A b.\n', 'a', 'b', 'b', 'javascript:alert(1)')
    ).rejects.toThrow("That address can't be linked.");
    await expect(format('A b.\n', 'a', 'b')).rejects.toThrow("can't be linked");
    await expect(
      format('See https://a.b.c/d now.\n', 'strong', 'a.b')
    ).rejects.toThrow('the whole address');
    await expect(
      format('See https://a.dev now.\n', 'a', 'https://a.dev')
    ).rejects.toThrow('always a link');
    await expect(format('Half!done.\n', 'strong', 'Half!')).rejects.toThrow(
      "Markdown can't format exactly this selection."
    );
  });
});

it.each([
  [' /docs ', '/docs'],
  ['https://a.dev/x y', 'https://a.dev/x%20y'],
  ['mailto:a@b.dev', 'mailto:a@b.dev'],
  ['/a_(b)', '/a_%28b%29'],
  ['/a\u00a0b\u2028<c>\\', '/a%C2%A0b%E2%80%A8%3Cc%3E%5C'],
  ['JavaScript:alert(1)', undefined],
  ['data:text/html,x', undefined],
  ['java\nscript:x', undefined],
  ['', undefined]
])('will link to %j only as %j', (href, expected) => {
  expect(address(href)).toBe(expected);
});
