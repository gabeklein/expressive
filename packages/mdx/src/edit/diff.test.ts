import { expect, it } from 'vitest';

import mdx from '../vite';
import { diff } from './diff';
import type { Ranges } from './ranges';

const plugin = mdx() as any;

plugin.configResolved({ root: '/', command: 'build' });

const read = (source: string): Promise<Ranges> =>
  plugin.api.expressiveRanges(source, '/page.mdx');
const side = async (source: string) => ({ source, page: await read(source) });

/** What shows both, by what is marked, and how many changes that is. */
async function show(before: string, after: string) {
  const { source, count, page } = await diff(
    await side(before),
    await side(after),
    read
  );

  expect(page).toBeTruthy();

  const text = source
    .replaceAll('\u200b', '')
    .replace(/<div data-mdx-change="(\w+)">\n\n([^]*?)\n\n<\/div>/g, '[$1: $2]')
    .replace(/<mdx-ins>([^]*?)<\/mdx-ins>/g, '{+$1+}')
    .replace(/<mdx-del>([^]*?)<\/mdx-del>/g, '{-$1-}')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return [text, count];
}

it('will mark the words that differ', async () => {
  expect(await show('One two three.\n', 'One 2 three!\n')).toEqual([
    'One {-two-}{+2+} three{-.-}{+!+}',
    1
  ]);
  expect(
    await show('The cat sat on a mat.\n', 'The cat was lying on a mat.\n')
  ).toEqual(['The cat {-sat-}{+was lying+} on a mat.', 1]);
});

it('will mark all of what has little left', async () => {
  expect(
    await show('# A b c d e\n\nKept.\n', '# Vv ww xx yy zz\n\nKept.\n')
  ).toEqual(['[del: # A b c d e]\n\n[ins: # Vv ww xx yy zz]\n\nKept.', 2]);
  expect(await show('- one\n- x y z\n', '- one two\n- x y z\n')).toEqual([
    '- one{+ two+}\n- x y z',
    1
  ]);
  expect(await show('| a |\n| - |\n| b |\n', '| c |\n| - |\n| b |\n')).toEqual([
    '| {-a-}{+c+} |\n| - |\n| b |',
    1
  ]);
});

it('will mark formatting that differs, and keep what is shared', async () => {
  expect(
    await show(
      'Some **bold text** and `code` in [a link](/x) here.\n',
      'Some **bold words** and `code()` in [a link](/y) *here*.\n'
    )
  ).toEqual([
    'Some **bold {-text-}{+words+}** and {-`code`-}{+`code()`+} in {-[a link](/x) here-}{+[a link](/y) *here*+}.',
    1
  ]);
});

it('will show a wrapped line that was removed on one line', async () => {
  expect(
    await show('Stays one two\nthree here now.\n', 'Stays here now.\n')
  ).toEqual(['Stays {-one two three -}here now.', 1]);
  expect(
    await show('> A line\n> and more.\n', '> A line\n> and much more.\n')
  ).toEqual(['> A line\n> and {+much +}more.', 1]);
});

it('will show a component that was removed as its source', async () => {
  expect(
    await show(
      'With <Badge>a `b`</Badge> in it, and more.\n',
      'With in it, and more.\n'
    )
  ).toEqual(['With {-``<Badge>a `b`</Badge>`` -}in it, and more.', 1]);
  expect(
    await show(
      'Stays.\n\nText with {1 + 1} in it.\n\n<Note>\n\n```ts\nx\n```\n\n</Note>\n',
      'Stays.\n'
    )
  ).toEqual([
    'Stays.\n\n[del: ```mdx\nText with {1 + 1} in it.\n```]\n\n[del: ````mdx\n<Note>\n\n```ts\nx\n```\n\n</Note>\n````]',
    2
  ]);
});

it('will mark paragraphs added and removed in their place', async () => {
  expect(
    await show('One.\n\nTwo.\n\nThree.\n', 'Two.\n\nNew.\n\nThree.\n')
  ).toEqual(['[del: One.]\n\nTwo.\n\n[ins: New.]\n\nThree.', 2]);
  expect(await show('One.\n', '{/* nothing */}\n')).toEqual([
    '[del: One.]\n\n[ins: {/* nothing */}]',
    2
  ]);
  expect(await show('One.\n', '')).toEqual(['[del: One.]', 1]);
});

it('will mark items added and removed in a list', async () => {
  expect(
    await show(
      '- One is here\n- Two\n- Three was here\n- Four\n',
      '- Zero\n- One is here\n- Three is here\n- Four\n'
    )
  ).toEqual([
    '- {+Zero+}\n- One is here\n- {-Two-}\n- Three {-was-}{+is+} here\n- Four',
    3
  ]);
  expect(await show('* One\n* Two\n', '* Two\n')).toEqual([
    '* {-One-}\n* Two',
    1
  ]);
  expect(
    await show('- One\n  - In it\n- Two\n', '- One\n  - In it, more\n- Two\n')
  ).toEqual(['- One\n  - In it{+, more+}\n- Two', 1]);
});

it('will show a task that was done before and after', async () => {
  expect(
    await show('- [ ] One\n- [x] Two\n', '- [x] One\n- [X] Two\n')
  ).toEqual(['- [ ] {-One-}\n- [x] {+One+}\n- [X] Two', 1]);
});

it('will show both of what cannot be one', async () => {
  const cases = [
    ['## Same title here', '### Same title here'],
    ['```ts\nlet a = 1;\n```', '```ts\nlet a = 2;\n```'],
    ['1. One two', '2. One two'],
    ['<Note a>One two</Note>', '<Note b>One two</Note>'],
    ['> One two three\n>\n> Four', '> One two three'],
    ['> One two three\n>\n> - Four', '> One two three\n>\n> Four'],
    ['> - One\n> - Two three', '> - Two three']
  ];

  for (const [before, after] of cases)
    expect((await show(before!, after!))[0]).toMatch(/^\[del: [^]*\[ins: /);
});

it('will show both when marks would not be read back', async () => {
  const before = await side('One two three.\n');
  const after = await side('One 2 three.\n');
  const { source, count } = await diff(before, after, async (x) =>
    x.includes('mdx-ins') ? Promise.reject(new Error('no')) : read(x)
  );

  expect(source).toContain('data-mdx-change="del"');
  expect(count).toBe(1);
});

it('will mark items that go over several lines', async () => {
  expect(
    await show(
      '- One of a few words\n- Two *is*\n  *here* **too <Badge />**\n',
      '- One of a few words\n'
    )
  ).toEqual([
    '- One of a few words\n- {-Two *is* *here* **too `<Badge />`**-}',
    1
  ]);
  expect(
    await show(
      '- One of a few words\n',
      '- One of a few words\n- Two *is*\n  *here* too\n'
    )
  ).toEqual(['- One of a few words\n- {+Two *is*\n+}  {+*here* too+}', 1]);
  expect(await show('One.\n\n***\n', 'One.\n\n---\n')).toEqual([
    'One.\n\n[del: ***]\n\n[ins: ---]',
    2
  ]);
});

it('will show a whole list again if what was removed cannot be marked', async () => {
  for (const [code, item] of [
    ['import {X} from "./x"\n\n', '<X />'],
    ['import {X} from "./x"\n\n', '<X>\n  Text.\n  </X>'],
    ['export const a = 1\n\n', '{a}'],
    ['', '---'],
    ['', '```\n  code\n  ```']
  ]) {
    const [shown] = await show(
      `${code}- one\n- two\n\n  ${item}\n- three\n`,
      '- one\n- three\n'
    );

    expect(shown).toContain('[ins: - one\n- three]');
    expect(shown).toContain('[del: ');
    expect(String(shown).replace(/\[del: [^]*?\n?```\]/g, '')).not.toMatch(
      /<X|\{a\}/
    );
  }
});

it('will not take the number of an item for its text', async () => {
  expect(
    await show(
      '1. alpha\n2. beta\n3. gamma\n4. delta\n',
      '1. alpha\n2. gamma\n3. delta\n'
    )
  ).toEqual(['1. alpha\n2. {-beta-}\n2. gamma\n3. delta', 1]);
});

it('will mark all of a text with little left, and an address whole', async () => {
  const kept = '> One long enough that both quotes are paired by it.\n>\n';

  expect(
    await show(`${kept}> a b c d e f\n`, `${kept}> a u v w x y\n`)
  ).toEqual([`${kept}> {-a b c d e f-}{+a u v w x y+}`, 1]);
  expect(await show(`${kept}> ## Item\n`, `${kept}> Item\n`)).toEqual([
    `[del: ${kept}> ## Item]\n\n[ins: ${kept}> Item]`,
    1
  ]);
  expect(await show('One a b c d.\n', 'One v w x y.\n')).toEqual([
    '[del: One a b c d.]\n\n[ins: One v w x y.]',
    2
  ]);
  expect(
    await show('See https://a.dev/one now.\n', 'See https://a.dev/two now.\n')
  ).toEqual(['See {-https://a.dev/one-}{+https://a.dev/two+} now.', 1]);
});

it('will mark a row or an item removed with nothing in it', async () => {
  const table = (row = '') => `| a | b |\n| - | - |\n${row}| 3 | 4 |\n`;

  expect(await show(table('|  | 2 |\n'), table())).toEqual([
    table('|  | {-2-} |\n').trim(),
    1
  ]);

  const [shown, count] = await show('- one\n-\n- three\n', '- one\n- three\n');

  expect(shown).not.toContain('[del');
  expect(count).toBe(1);
});
