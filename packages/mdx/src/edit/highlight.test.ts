// @vitest-environment happy-dom

import { afterEach, expect, it, vi } from 'vitest';

import {
  changesIn,
  type Highlight,
  Highlighter,
  linesOf,
  outline,
  selectionIn
} from './highlight';

const box = (left: number, top: number, right: number, bottom: number) => ({
  left,
  top,
  right,
  bottom
});
const frame = () => new Promise((done) => requestAnimationFrame(done));
const textOf = ({ kind, parts }: Highlight) => [
  kind,
  parts.map(([node, from, to]) => node.data.slice(from, to)).join('|')
];
const layers = () => [
  ...document.querySelectorAll<SVGElement>('[data-mdx-highlights]')
];

let cleanup = () => {};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it('will bring together boxes of one line, and lines that touch', () => {
  expect(
    linesOf([box(50, 0, 80, 20), box(80, 3, 100, 18), box(0, 24, 97, 44)])
  ).toEqual([[box(50, 0, 100, 22), box(0, 22, 100, 44)]]);
  expect(linesOf([box(2, 0, 50, 20), box(0, 24, 90, 44)])).toEqual([
    [box(0, 0, 50, 22), box(0, 22, 90, 44)]
  ]);
});

it('will keep apart lines that do not touch', () => {
  const apart = [
    [box(90, 0, 100, 20), box(0, 24, 30, 44)],
    [box(0, 0, 100, 20), box(0, 80, 100, 100)],
    [box(0, 80, 100, 100), box(0, 0, 100, 20)]
  ];

  for (const lines of apart)
    expect(linesOf(lines)).toEqual(lines.map((x) => [x]));
});

it('will outline text with round corners, going around its steps once', () => {
  const corners = (path: string) => path.match(/Q/g)!.length;

  expect(outline([box(10, 10, 50, 30)])).toBe(
    'M47 8Q52 8 52 13L52 27Q52 32 47 32L13 32Q8 32 8 27L8 13Q8 8 13 8Z'
  );
  expect(corners(outline([box(50, 0, 100, 22), box(0, 22, 100, 44)]))).toBe(6);
  expect(corners(outline([box(0, 0, 100, 22), box(0, 22, 100, 44)]))).toBe(4);
});

it('will find what is selected of the prose, by block', () => {
  document.body.innerHTML =
    '<p><mdx-text>One <b>two</b></mdx-text></p><p>Not prose</p><p><mdx-text>Three</mdx-text></p>';

  const [first, , last] = document.querySelectorAll('p');
  const range = document.createRange();

  range.setStart(first!.querySelector('mdx-text')!.firstChild!, 2);
  range.setEnd(last!.querySelector('mdx-text')!.firstChild!, 3);
  expect(selectionIn(range).map(textOf)).toEqual([
    ['selection', 'e |two'],
    ['selection', 'Thr']
  ]);

  const { firstChild } = first!.querySelector('b')!;

  range.setStart(firstChild!, 1);
  range.setEnd(firstChild!, 2);
  expect(selectionIn(range).map(textOf)).toEqual([['selection', 'w']]);
});

it('will find what was added and removed, joined where nothing is between', () => {
  document.body.innerHTML =
    '<ul><li><mdx-del>a</mdx-del><b><mdx-del>b</mdx-del></b><mdx-ins>c</mdx-ins>\u200b<mdx-ins>d</mdx-ins> e <mdx-ins>f</mdx-ins>' +
    '<ul><li><mdx-ins>g</mdx-ins></li></ul></li></ul><div><mdx-del>h</mdx-del></div>';

  expect(changesIn(document).map(textOf)).toEqual([
    ['del', 'a|b'],
    ['ins', 'c|d'],
    ['ins', 'f'],
    ['ins', 'g'],
    ['del', 'h']
  ]);
});

it('will draw text where it can be seen, over what sticks', async () => {
  document.body.innerHTML =
    '<p>Plain</p><section style="overflow: auto"><i style="display: inline; overflow: hidden">Long</i></section><header style="position: sticky">Stuck</header>';

  const [plain, long, stuck] = ['p', 'i', 'header'].map(
    (x) => document.querySelector(x)!.firstChild as Text
  );
  const rects = vi
    .spyOn(Range.prototype, 'getClientRects')
    .mockReturnValue([new DOMRect(10, 10, 100, 20)] as any);

  document.querySelector('section')!.getBoundingClientRect = () =>
    new DOMRect(0, 0, 60, 100);

  let found: Highlight[] = [
    { kind: 'selection', parts: [[plain!, 0, 5]] },
    { kind: 'ins', parts: [[long!, 0, 99]] },
    { kind: 'del', parts: [[stuck!, 0, 5]] }
  ];
  const drawn = new Highlighter(() => found);

  cleanup = () => drawn.remove();
  drawn.draw();
  drawn.draw();
  await frame();

  const [under, over] = layers();
  const paths = (x?: Element) =>
    [...x!.querySelectorAll('path')].map((x) => x.getAttribute('data-kind'));

  expect(paths(under)).toEqual(['selection', 'ins']);
  expect(paths(over)).toEqual(['del']);
  expect(under!.innerHTML).toContain('112 13');
  expect(under!.innerHTML).toContain('62 13');

  found = found.slice(0, 2);
  drawn.scroll({ target: document } as any);
  await frame();
  expect(paths(over)).toEqual([]);

  rects.mockClear();
  drawn.scroll({ target: document } as any);
  await frame();
  expect(rects).not.toBeCalled();

  rects.mockReturnValue([new DOMRect(70, 10, 100, 20)] as any);
  drawn.scroll({ target: document.querySelector('section') } as any);
  await frame();
  expect(paths(under)).toEqual(['selection']);

  drawn.remove();
  expect(layers()).toEqual([]);
});
