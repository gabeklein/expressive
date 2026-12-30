import { Children, isValidElement } from 'react';
import { Fragment, jsx as _jsx, jsxs as _jsxs } from 'react/jsx-runtime';
import { host } from '@expressive/jsx/jsx-runtime';
import { mark, original, portals, root, stamp } from './style';

import type { Component as ReactComponent, ElementType, CSSProperties as ReactCSSProperties, JSX as ReactJSX, ReactNode } from 'react';

declare module '@expressive/mvc/host' {
  interface Host {
    node: ReactNode;
    intrinsics: ReactJSX.IntrinsicElements;
    elementClass: ReactComponent<any, any>;
  }
}

// `refs`, which only `@types/react` before 19 requires. Aliased out here, since inside
// the block below the .d.ts bundler's `Component` would name mvc's.
type LegacyRefs = Pick<ReactComponent, Extract<'refs', keyof ReactComponent>>;

declare module '@expressive/mvc' {
  interface Component extends LegacyRefs {}
}

const jsx: typeof _jsx = portals((type, props, key) => _jsx(root(type), stamp(props), key));
const jsxs: typeof _jsxs = portals((type, props, key) => _jsxs(root(type), stamp(props), key));

const neutral = {
  jsx: portals<typeof _jsx>((type, props, key) => _jsx(root(type), mark(props), key)),
  jsxs: portals<typeof _jsxs>((type, props, key) => _jsxs(root(type), mark(props), key))
};

type Runtime = { jsx: typeof _jsx; jsxs: typeof _jsxs };

const SLOT = Symbol.for('@expressive/react.jsx');
const latest: Runtime & { to?: Runtime } = (globalThis as any)[SLOT] ||= {
  jsx: ((type, props, key) => latest.to!.jsx(type, props, key)) as typeof _jsx,
  jsxs: ((type, props, key) => latest.to!.jsxs(type, props, key)) as typeof _jsxs
};

latest.to = neutral;

host({
  jsx: latest.jsx,
  jsxs: latest.jsxs,
  Fragment,
  isElement: isValidElement,
  childrenOf: Children.toArray,
  typeOf(node){
    return isValidElement(node) ? original(node.type) : undefined;
  },
  propsOf(node){
    return isValidElement(node) ? node.props as Record<string, unknown> : {};
  }
});

/**
 * Classic JSX factory on the styled runtime - hosts the type and stamps the author as `jsx` does.
 *
 * TypeScript and esbuild compile `<X {...props} key={k} />` to `createElement` from the
 * `jsxImportSource` root, so a key after a spread lands here. `key` comes off `props`;
 * children land on `props.children`.
 */
function createElement(type: ElementType, props?: Record<string, unknown> | null, ...children: unknown[]) {
  const { key, ...rest } = props || {};

  if (children.length) rest.children = children.length > 1 ? children : children[0];

  return (children.length > 1 ? jsxs : jsx)(type, rest, key === undefined ? undefined : String(key));
}

type Styled = { [attribute: `_${string}`]: unknown };
type StyleProp = string | ReactCSSProperties | false | null | undefined | readonly StyleProp[];
type Widen<P> = Omit<P, 'style'> & Styled & { style?: StyleProp };

export declare namespace JSX {
  type ElementType = ReactJSX.ElementType;
  interface Element extends ReactJSX.Element {}
  interface ElementClass extends ReactJSX.ElementClass {}
  interface ElementAttributesProperty extends ReactJSX.ElementAttributesProperty {}
  interface ElementChildrenAttribute extends ReactJSX.ElementChildrenAttribute {}
  type LibraryManagedAttributes<C, P> = ReactJSX.LibraryManagedAttributes<C, P>;
  interface IntrinsicAttributes extends ReactJSX.IntrinsicAttributes, Styled {}
  interface IntrinsicClassAttributes<T> extends ReactJSX.IntrinsicClassAttributes<T> {}
  type IntrinsicElements = {
    [K in keyof ReactJSX.IntrinsicElements]: Widen<ReactJSX.IntrinsicElements[K]>;
  };
}

export { createElement, Fragment, jsx, jsxs };
