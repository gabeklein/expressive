import { Application, GridLayout } from '@nativescript/core';
import type { RenderNode } from '@expressive/jsx';

import { render } from './host';

let running = false;

function run(node: RenderNode) {
  if (running) return;
  running = true;

  (globalThis as any).__onLiveSyncCore = () => {};

  Application.run({
    create() {
      const root = new GridLayout();
      render(node, root);
      return root;
    }
  });
}

export { Fragment, Portal, Style, style } from '@expressive/jsx';
export { render } from './host';
export { run };
