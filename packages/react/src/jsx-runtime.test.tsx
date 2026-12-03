import './jsx-runtime';

import { describe, expect, expectTypeOf, it } from 'vitest';
import { createElement, Fragment as ReactFragment } from 'react';
import { childrenOf, Fragment, isElement, jsx, propsOf, typeOf } from '@expressive/jsx/jsx-runtime';
import { createElement as styledCreate, jsx as styledJsx, jsxs as styledJsxs } from './jsx-runtime';
import { wrap } from './style';
import type { JSX as ReactJSX } from 'react';
import type { JSX } from '@expressive/jsx/jsx-runtime';

const element = createElement('div', { id: 'foo' });

describe('host registration', () => {
  it('will create host elements', () => {
    const node = jsx('span', { children: 'hi' }) as React.ReactElement;

    expect(isElement(node)).toBe(true);
    expect(node.type).toBe('span');
  });

  it('will translate Fragment sentinel to host Fragment', () => {
    const node = jsx(Fragment, {}) as React.ReactElement;

    expect(node.type).toBe(ReactFragment);
    expect(typeOf(node)).toBe(Fragment);
  });
});

describe('introspection', () => {
  it('will flatten children', () => {
    const items = childrenOf(['a', ['b', element]]);

    expect(items).toHaveLength(3);
    expect(items[0]).toBe('a' as never);
  });

  it('will read elements', () => {
    expect(isElement(element)).toBe(true);
    expect(isElement({ type: 'div' })).toBe(false);
    expect(typeOf(element)).toBe('div');
    expect(typeOf('text')).toBeUndefined();
    expect(propsOf(element)).toEqual({ id: 'foo' });
    expect(propsOf('text')).toEqual({});
  });
});

describe('types', () => {
  it('will accept agnostic element types', () => {
    expectTypeOf<JSX.ElementType>().toExtend<ReactJSX.ElementType>();
  });
});

describe('styled runtime', () => {
  it('will host function components it creates', () => {
    function Button() {
      return null;
    }

    expect(styledJsx(Button, {}).type).toBe(wrap(Button));
    expect(styledJsxs('div', { children: [] }).type).toBe('div');
  });

  it('will host types through createElement', () => {
    function Item() {
      return null;
    }

    const one = styledCreate(Item, { key: 1, id: 'a' }, 'child');
    const many = styledCreate('ul', null, 'a', 'b');

    expect(one.type).toBe(wrap(Item));
    expect(one.key).toBe('1');
    expect(one.props).toEqual({ id: 'a', children: 'child' });
    expect(many.key).toBeNull();
    expect(many.props).toEqual({ children: ['a', 'b'] });
    expect(styledCreate('br').props).toEqual({});
  });
});
