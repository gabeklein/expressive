import { expect, it } from 'vitest';

import { childrenOf, isElement, propsOf, typeOf } from './jsx-runtime';

it('will read the elements it creates', () => {
  const child = <text>hi</text>;
  const element = <view label="note">{child}{'text'}</view>;

  expect(isElement(element)).toBe(true);
  expect(isElement('text')).toBe(false);
  expect(typeOf(element as any)).toBe('view');
  expect(propsOf(element as any).label).toBe('note');
  expect(childrenOf(propsOf(element as any).children as any)).toEqual([child, 'text']);
});
