import { expect, it } from 'vitest';

import { match, merge } from './merge';

it.each([
  ['abcd', 'abcd', '00 11 22 33'],
  ['abcd', 'axcd', '00 22 33'],
  ['abcd', 'acbd', '00 21 33'],
  ['abc', 'xabyc', '01 12 24'],
  ['ab', '', '']
])('will match %s to %s in order', (from, to, expected) => {
  const pairs = match([...from], [...to]);

  expect(pairs.map((x) => x.join('')).join(' ')).toBe(expected);
});

it('will merge changes in different places, and nothing in the same', async () => {
  const base = 'One.\n\nTwo.\n\nThree.\n';

  expect(
    await merge(base.replace('One', '1'), base, base.replace('Three', '3'))
  ).toBe('1.\n\nTwo.\n\n3.\n');
  expect(
    await merge(base.replace('Two', '2'), base, base.replace('Two', 'II'))
  ).toBeUndefined();
});
