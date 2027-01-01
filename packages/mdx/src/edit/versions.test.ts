import { afterEach, beforeEach, expect, it, vi, type Mock } from 'vitest';

import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import mdx from '../vite';
import { BLANK } from './blank';
import type { Op } from './markdown';
import { Versions, type Host } from './versions';

let root: string;
let file: string;
let host: Host;
let tell: Mock<(event: string, data: any) => void>;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'versions-'));
  file = join(root, 'page.mdx');
  tell = vi.fn();

  const plugin = mdx() as any;

  plugin.configResolved({ root, command: 'build' });
  host = {
    root,
    tell,
    read: plugin.api.expressiveRanges,
    reload: vi.fn(async () => {})
  };
});

afterEach(() => {
  vi.useRealTimers();
  rmSync(root, { recursive: true });
});

async function open(source: string) {
  writeFileSync(file, source);

  return new Versions(host, file, source, (await host.read(source, file))!);
}

const typing = (run: number, text: string): Op => ({ type: 'text', run, text });
const disk = () => readFileSync(file, 'utf8');
const moved = () => tell.mock.calls.findLast(([x]) => x == 'moved')![1];

const wait = (ms: number) =>
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + ms });

it('will keep a change until it is saved', async () => {
  const page = await open('One.\n\nTwo.\n');
  const { id } = page.page;

  await page.change(typing(1, 'Dos.'));

  expect(page.source).toBe('One.\n\nDos.\n');
  expect(disk()).toBe('One.\n\nTwo.\n');
  expect(page.has(id) && page.has(page.page.id)).toBe(true);
  expect(host.reload).toBeCalledWith(file);
  expect(moved()).toEqual({
    from: id,
    to: page.page.id,
    runs: [
      [0, 0],
      [1, 1]
    ],
    blocks: [
      [0, 0],
      [1, 1]
    ],
    lost: []
  });
  expect(page.status).toEqual({
    page: page.page.id,
    file: 'page.mdx',
    versions: [
      { label: 'Page opened', time: expect.any(Number) },
      { label: 'Typing', time: expect.any(Number) }
    ],
    at: 1,
    saved: 0,
    conflict: false
  });

  await page.save();

  expect(disk()).toBe('One.\n\nDos.\n');
  expect(page.status.saved).toBe(1);
  expect(await page.wrote(disk())).toBe(false);

  tell.mockClear();
  await page.save();
  await page.change(typing(1, 'Dos.'));
  await page.discard();
  expect(tell).not.toBeCalled();
});

it('will take typing without a pause as one change', async () => {
  const page = await open('One.\n\nTwo.\n');
  const count = async (op: Op) => {
    await page.change(op);
    return page.status.versions.length;
  };

  expect(await count(typing(0, 'One, t'))).toBe(2);
  expect(await count(typing(0, 'One, two.'))).toBe(2);
  expect(await count(typing(1, 'Three.'))).toBe(3);
  wait(2000);
  expect(await count(typing(1, 'Three!'))).toBe(4);
  await page.save();
  expect(await count(typing(1, 'Three!!'))).toBe(5);
  expect(
    await count({
      type: 'format',
      tag: 'strong',
      from: { run: 1, offset: 0 },
      to: { run: 1, offset: 5 }
    })
  ).toBe(6);
  expect(
    await count({
      type: 'replace',
      text: 'x',
      from: { run: 1, offset: 5 },
      to: { run: 2, offset: 1 }
    })
  ).toBe(7);
});

it('will tell where text went when its runs change', async () => {
  const page = await open('One two.\n\nThree.<b />\n');
  const { caret } = await page.change({
    type: 'split',
    from: { run: 0, offset: 4 },
    to: { run: 0, offset: 4 }
  });

  expect(caret).toEqual({ block: 1, offset: 0 });
  expect(moved()).toMatchObject({
    blocks: [
      [0, 1],
      [1, 2]
    ],
    runs: [[1, 2]]
  });
});

it('will not say a run is the same when typing moved text out of it', async () => {
  const page = await open('See https://a.dev now.\n');

  await page.change(typing(1, 'https://b.dev'));
  expect(moved().runs).toEqual([
    [0, 0],
    [1, 1],
    [2, 2]
  ]);
  await page.change(typing(1, 'https://b.dev or'));
  expect(moved()).toMatchObject({ runs: [], blocks: [[0, 0]] });
});

it('will undo, redo, and drop what was undone on another change', async () => {
  const page = await open('One.\n\nTwo.\n\nThree.\n');

  await page.change({
    type: 'join',
    block: 1
  });
  await page.travel(0);
  expect(page.source).toBe('One.\n\nTwo.\n\nThree.\n');
  await page.travel(1);
  expect(page.source).toBe('One.Two.\n\nThree.\n');
  expect(moved().blocks).toEqual([
    [0, 0],
    [1, 0],
    [2, 1]
  ]);

  const { status } = page;

  await page.travel(1);
  await expect(page.travel(9)).rejects.toThrow("can't be shown");
  expect(page.status).toEqual(status);

  await page.travel(0);
  await page.change(typing(0, 'Uno.'));
  expect(page.source).toBe('Uno.\n\nTwo.\n\nThree.\n');
  expect(page.status.versions.length).toBe(2);
});

it('will save without empty paragraphs, and take them out', async () => {
  const page = await open('One.\n');
  const end = { run: 0, offset: 4 };
  const split: Op = { type: 'split', from: end, to: end };

  await page.tidy();
  await page.change(split);
  expect(page.source).toBe(`One.\n\n${BLANK}\n`);
  expect(page.isSaved).toBe(true);

  await page.tidy();
  expect(page.source).toBe('One.\n');
  expect(page.status.versions.length).toBe(1);

  await page.change(typing(0, 'Uno.'));
  await page.change(split);
  await page.save();
  expect(disk()).toBe('Uno.\n');

  await page.travel(1);
  await page.change(split);
  await page.travel(1);
  await page.change(split);
  await page.travel(0);
  await page.travel(2);
  expect(page.source).toBe(`Uno.\n\n${BLANK}\n`);
});

it('will take out a paragraph that was emptied', async () => {
  const page = await open('One.\n\nTwo.\n');

  await page.change(typing(0, ''));
  await page.tidy();
  expect(page.source).toBe('Two.\n');
  expect(page.status).toMatchObject({ versions: { length: 2 }, at: 1 });
});

it("will keep an empty paragraph that can't be left out", async () => {
  const page = await open('<Note>\n  One.\n</Note>\n');
  const read = host.read;

  await page.change(typing(0, ''));
  host.read = async (x, id) => (x.includes(BLANK) ? read(x, id) : undefined);

  await page.tidy();
  expect(page.source).toContain(BLANK);
  await expect(page.save()).rejects.toThrow('an empty paragraph');
});

it('will take in changes made elsewhere', async () => {
  const page = await open('One.\n\nTwo.\n\nThree.\n');

  expect(await page.wrote('Zero.\n\nOne.\n\nTwo.\n\nThree.\n')).toBe(true);
  expect(moved().blocks).toEqual([
    [0, 1],
    [1, 2],
    [2, 3]
  ]);
  expect(page.isSaved).toBe(true);

  await page.change(typing(3, 'Tres.'));
  expect(await page.wrote('Null.\n\nOne.\n\nTwo.\n\nThree.\n')).toBe(true);
  expect(page.source).toBe('Null.\n\nOne.\n\nTwo.\n\nTres.\n');
  expect(await page.wrote('Null.\n\nOne.\n\nTwo.\n\nTres.\n')).toBe(false);
  expect(page.isSaved).toBe(true);
});

it('will hold a conflict until the page is discarded or it is gone', async () => {
  const page = await open('One.\n\nTwo.\n');

  await page.change(typing(0, 'Uno.'));
  writeFileSync(file, 'I.\n\nTwo.\n');
  expect(await page.wrote(disk())).toBe(false);
  expect(page.status).toMatchObject({ conflict: true, saved: -1 });
  await expect(page.save()).rejects.toThrow('page.mdx also changed on disk');

  expect(await page.wrote('One.\n\n<Broken\n')).toBe(false);
  expect(page.status.conflict).toBe(true);
  expect(await page.wrote('One.\n\nTwo!\n')).toBe(true);
  expect(page.status.conflict).toBe(false);
  expect(page.source).toBe('Uno.\n\nTwo!\n');

  await page.wrote('I.\n\nTwo!\n');
  await page.discard();
  expect(page.source).toBe('I.\n\nTwo!\n');
  expect(page.status).toMatchObject({
    conflict: false,
    versions: { length: 4 },
    at: 3
  });
});

it('will show a page broken elsewhere, and discard to it', async () => {
  const page = await open('One.\n');

  expect(await page.wrote('<Broken\n')).toBe(true);
  expect(page.source).toBe('<Broken\n');

  await page.travel(0);
  await page.discard();
  expect(page.source).toBe('<Broken\n');
  expect(page.status).toMatchObject({ versions: { length: 2 }, saved: 1 });
});

it('will not write over a file it has not read, or outside the project', async () => {
  const page = await open('One.\n');

  await page.change(typing(0, 'Uno.'));
  writeFileSync(file, 'Unseen.\n');
  await expect(page.save()).rejects.toThrow('also changed on disk');

  mkdirSync(join(root, 'app'));
  symlinkSync(file, join(root, 'app/link.mdx'));
  host.root = join(root, 'app');
  file = join(root, 'app/link.mdx');

  const linked = await open('One.\n');

  await linked.change(typing(0, 'Uno.'));
  await expect(linked.save()).rejects.toThrow('outside the project');
  expect(disk()).toBe('One.\n');
});

it('will follow a paragraph whose typing is undone', async () => {
  const page = await open('One.\n\nTwo.\n\nThree.\n');

  await page.change(typing(1, 'Dos.'));
  await page.travel(0);
  expect(moved().blocks).toEqual([
    [0, 0],
    [1, 1],
    [2, 2]
  ]);
});

it('will save what changed elsewhere with a version from before it', async () => {
  const page = await open('One.\n\nTwo.\n\nThree.\n');
  const wrote = (source: string) => {
    writeFileSync(file, source);
    return page.wrote(source);
  };

  await page.change(typing(0, 'Uno.'));
  await wrote('One.\n\nTwo.\n\nTres.\n');
  await page.travel(1);
  await page.save();
  expect(disk()).toBe('Uno.\n\nTwo.\n\nTres.\n');
  expect(page.source).toBe(disk());

  await page.travel(0);
  await page.save();
  expect(disk()).toBe('One.\n\nTwo.\n\nTres.\n');
});

it('will keep what was undone when the file changes elsewhere', async () => {
  const page = await open('One.\n\nTwo.\n');

  await page.change(typing(0, 'Uno.'));
  await page.travel(0);
  await page.wrote('One.\n\nDos.\n');
  expect(page.source).toBe('One.\n\nDos.\n');
  expect(page.status).toMatchObject({
    versions: { length: 3 },
    at: 2,
    saved: 2
  });
  await page.travel(1);
  expect(page.source).toBe('Uno.\n\nTwo.\n');
});

it('will end a conflict when the change is undone', async () => {
  const page = await open('One.\n\nTwo.\n');

  await page.change(typing(0, 'Uno.'));
  writeFileSync(file, 'I.\n\nTwo.\n');
  await page.wrote(disk());
  await page.travel(0);
  expect(page.status.conflict).toBe(false);
  await page.save();
  expect(page.source).toBe('I.\n\nTwo.\n');
  expect(disk()).toBe(page.source);
});

it('will not save a file that was deleted', async () => {
  const page = await open('One.\n');

  await page.change(typing(0, 'Uno.'));
  rmSync(file);
  await expect(page.save()).rejects.toThrow('page.mdx was deleted');
});

it('will say what made each version', async () => {
  const page = await open('One.\n\nTwo.\n');
  const at = (offset: number) => ({ run: 0, offset });

  await page.change({ type: 'format', from: at(0), to: at(3), tag: 'em' });
  await page.change({ type: 'join', block: 1 });
  await page.change({ type: 'split', from: at(1), to: at(1) });
  await page.wrote('One.\n\nTwo.\n\nThree.\n');
  await page.discard();

  expect(page.status.versions.map((x) => x.label)).toEqual([
    'Page opened',
    'Italic',
    'Joined paragraphs',
    'New paragraph',
    'Discarded'
  ]);
  await page.wrote('Four.\n');
  expect(page.status.versions.at(-1)!.label).toBe('Changed on disk');
});

it('will not send a page to itself once its file can be read again', async () => {
  const page = await open('One.\n');

  await page.wrote('<One\n');
  await page.wrote('One.\n');

  expect(page.source).toBe('One.\n');
  expect(tell).not.toBeCalledWith('moved', expect.anything());
});

it('will add a block, and leave it out of the file while it is empty', async () => {
  const page = await open('One.\n\nTwo.\n');

  expect(
    await page.change({ type: 'insert', after: 0, kind: 'ul' })
  ).toMatchObject({ caret: { block: 1, offset: 0, to: 0 } });
  expect(page.source).toBe(`One.\n\n- ${BLANK}\n\nTwo.\n`);
  expect(page.status.versions.at(-1)!.label).toBe('New block');
  expect(moved().blocks).toEqual([
    [0, 0],
    [1, 2]
  ]);

  await page.save();
  expect(disk()).toBe('One.\n\nTwo.\n');
});
