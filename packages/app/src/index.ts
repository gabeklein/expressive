import { Application, GridLayout } from '@nativescript/core';
import type { ContentView, LayoutBase } from '@nativescript/core';
import { Portal as Portal$ } from '@expressive/jsx';
import type { RenderNode } from '@expressive/jsx';

import { render } from './host';

let running = false;

/**
 * Start the app with `node` on a root `GridLayout`.
 *
 * Later calls are ignored. Each `create()` NativeScript makes - activity recreation, `resetRootView` - unmounts the previous tree first.
 * In dev builds it takes over NativeScript's live-sync hook, so hot edits patch in place instead of remounting the root.
 */
function run(node: RenderNode) {
  if (running) return;
  running = true;

  let release: (() => void) | undefined;

  if (__DEV__) (globalThis as any).__onLiveSyncCore = () => {};

  Application.run({
    create() {
      const root = new GridLayout();

      release?.();
      release = render(node, root);
      return root;
    }
  });
}

/** Render children into another view, keeping their context, ownership and boundaries. */
const Portal = Portal$ as unknown as (props: { into: LayoutBase | ContentView; children?: RenderNode }) => RenderNode;

export { Fragment, Style, style } from '@expressive/jsx';
export { render } from './host';
export { Portal, run };
