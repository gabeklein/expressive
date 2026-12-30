// @vitest-environment happy-dom

import { expect, it, vi } from 'vitest';

import { hostOf, pointAt, spotOf, takeBack } from './page';

function page(html: string) {
  document.body.innerHTML = html;

  return {
    body: document.body,
    runs: [...document.querySelectorAll<HTMLElement>('mdx-text')]
  };
}

const text = (value: string) => `<mdx-text>${value}</mdx-text>`;

it('will find the element all of a block is in', () => {
  const { body, runs } = page(`<aside><b>${text('a')}</b>${text('b')}</aside>`);

  expect(hostOf(runs)).toBe(body.firstChild);
  expect(hostOf(runs.slice(1))).toBe(body.firstChild);
});

it('will find the text nearest a point outside of it', () => {
  const { body, runs } = page(`<p>${text('ab')}<i>x</i>${text('cd')}</p>`);
  const [a, b] = runs as [HTMLElement, HTMLElement];
  const p = body.firstChild!;
  const [start, end] = [
    { el: a, offset: 0 },
    { el: b, offset: 2 }
  ];

  expect(spotOf(runs, a, 0, true)).toEqual(start);
  expect(spotOf(runs, b, 1, true)).toEqual(end);
  expect(spotOf(runs, p, 0, false)).toEqual(start);
  expect(spotOf(runs, p, 3, true)).toEqual(end);
  expect(spotOf(runs, p, 2, true)).toEqual({ el: b, offset: 0 });
  expect(spotOf(runs, p, 2, false)).toEqual({ el: a, offset: 2 });
});

it('will find the text under a point in any browser', () => {
  const { body } = page('<p>ab</p>');
  const at = document.createRange();

  vi.stubGlobal('document', { caretRangeFromPoint: () => at });
  at.setStart(body.firstChild!, 1);
  expect(pointAt(0, 0)).toEqual([body.firstChild, 1]);
  vi.stubGlobal('document', {
    caretPositionFromPoint: () => ({ offsetNode: body, offset: 0 })
  });
  expect(pointAt(0, 0)).toEqual([body, 0]);
  vi.stubGlobal('document', {});
  expect(pointAt(0, 0)).toBe(undefined);
  vi.unstubAllGlobals();
});

it('will take back nothing from a run it has not seen', () => {
  const { runs } = page(text('ab'));

  expect(takeBack(runs[0]!)).toBe('ab');
});
