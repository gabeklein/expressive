import type { Component } from '@expressive/mvc';
import { Route } from '@expressive/web';
import { childrenOf, isElement, propsOf } from '@expressive/web/jsx-runtime';

import { trim } from './scroll';

type Declared = {
  to?: string;
  label?: string;
  none?: boolean;
  redirect?: unknown;
  children?: Component.Node;
  meta?: { description?: string };
};

export type Page = { path: string; label: string; about?: string };

/** Each page a route tree declares, first to last - those `NavLinks` lists. */
export function pagesOf(
  children: Component.Node,
  base: string,
  section?: string
): Page[] {
  return childrenOf(children)
    .filter(isElement)
    .flatMap((node) => {
      const {
        to = '',
        none,
        redirect,
        meta,
        children,
        ...declared
      } = propsOf(node) as Declared;
      const path = to ? `${base}/${to}` : base;
      const label = declared.label ?? (to ? undefined : section);
      const inner = childrenOf(children);

      if (none || typeof redirect == 'string' || to.includes(':')) return [];
      if (inner.length) return pagesOf(inner, path.replace(/\/\*$/, ''), label);
      if (to.includes('*')) return [];

      return [{ path, label: label ?? path, about: meta?.description }];
    });
}

/** Those of the nearest Route, during render - the path of one at the root is empty. */
export function pages(): Page[] {
  const { children, label, path } = Route.get() as Route & {
    children?: Component.Node;
  };

  return pagesOf(children, trim(path).replace(/^\/$/, ''), label);
}
