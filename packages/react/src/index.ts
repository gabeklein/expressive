import { Component } from '@expressive/mvc';
import * as React from 'react';

import { seamElements } from './element';
import { hostComponent } from './style';
import { hostWith } from './styling';

import { Runtime } from './adapter';
import { weak } from './runtime';
import { ErrorBoundary, dedupe } from './boundary';
import { idle } from './idle';
import { strictState } from './strict';

// React detects class components by this brand (preact reads `prototype.render`).
Object.defineProperty(Component.prototype, 'isReactComponent', {
  value: true
});

const FIBER = new WeakMap<Component, { deref(): unknown }>();

Object.defineProperty(Component.prototype, '_reactInternals', {
  get(this: Component) {
    return FIBER.get(this)?.deref();
  },
  set(this: Component, fiber: object) {
    FIBER.set(this, weak(fiber));
  }
});

seamElements();
hostWith(hostComponent);

Object.assign(Runtime, {
  idle: idle(React),
  dedupe,
  ErrorBoundary,
  createElement: React.createElement,
  createContext: React.createContext,
  useContext: React.useContext,
  useEffect: React.useEffect,
  useState: strictState(React),
  useRef: React.useRef,
  useSyncExternalStore: React.useSyncExternalStore,
  startTransition: React.startTransition,
  Suspense: React.Suspense,
  ignore: [
    'updater',
    'refs',
    '_reactInternalInstance'
  ]
});

// `Model`, `Component` and the instructions come from `@expressive/mvc`; styling
// comes from here, so apps never import `@expressive/jsx` directly.
export { Css, Style, style } from '@expressive/jsx';
export { createElement } from './jsx-runtime';

// A type-only export, so this entry's .d.ts stays linked to the adapter's
// `Model`/`Component` augmentations; the bundler drops a bare import.
export type { Runtime } from './adapter';
