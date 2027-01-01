import { Application, GridLayout } from '@nativescript/core';
import { jsx } from '@expressive/jsx/jsx-runtime';
import { Router } from '@expressive/dev';
import type { Component } from '@expressive/mvc';
import { configure } from '@expressive/rpc';

import { render } from './host';

declare const __API_URL__: string;

const LIVE = Symbol.for('@expressive/dev#live');

let running = false;

/** Where calls go: the dev server a module loaded from, else the address a build was given. */
export const baseOf = (module: string, address: string) => (/^https?:/.test(module) ? new URL(module).origin : address);

/**
 * Start the app on a root `GridLayout`.
 *
 * Later calls are ignored. Each `create()` NativeScript makes - activity recreation, `resetRootView` - unmounts the previous tree first.
 */
export function start(App: () => Component.Node) {
  if (running) return;
  running = true;

  let router: Router | undefined;

  configure({ base: baseOf(import.meta.url, __API_URL__) });
  Router.on({ setup(self) { router = self; } });
  Object.assign(globalThis, { [LIVE]: () => router?.path });

  let release: (() => void) | undefined;

  Application.run({
    create() {
      const root = new GridLayout();

      release?.();
      release = render(jsx(App, {}), root);
      return root;
    }
  });
}
