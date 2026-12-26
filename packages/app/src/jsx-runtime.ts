import type { Component, Model } from '@expressive/mvc';
import type { RenderNode as Node } from '@expressive/jsx';

import type { Intrinsics, Style } from './tags';

type Loadable = ((props: any) => Node) | (abstract new (...args: any[]) => object);
type Module = Loadable | { default: Loadable };

declare module '@expressive/mvc/host' {
  interface Host {
    node: Node;
    intrinsics: Intrinsics;
    element: () => PromiseLike<Module>;
    elementClass: Model & { render(props?: any): Component.Node };
  }
}

declare module '@expressive/jsx/jsx-runtime' {
  namespace JSX {
    interface IntrinsicAttributes {
      style?: Style;
      [attribute: `_${string}`]: unknown;
    }
  }
}

export { childrenOf, Fragment, isElement, jsx, jsxs, propsOf, typeOf } from '@expressive/jsx/jsx-runtime';
export type { JSX } from '@expressive/jsx/jsx-runtime';
