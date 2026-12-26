import { expect, it } from 'vitest';

import { childrenOf, isElement, propsOf, typeOf } from './jsx-runtime';

it('will read the elements it creates', () => {
  const child = <label text="hi" />;
  const element = <stackLayout className="note">{child}{'text'}</stackLayout>;

  expect(isElement(element)).toBe(true);
  expect(isElement('text')).toBe(false);
  expect(typeOf(element as any)).toBe('stackLayout');
  expect(propsOf(element as any).className).toBe('note');
  expect(childrenOf(propsOf(element as any).children as any)).toEqual([child, 'text']);
});
