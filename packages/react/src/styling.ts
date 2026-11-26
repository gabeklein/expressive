import type { Component, Model } from '@expressive/mvc';

type Host = (instance: Component, render: Function, props: Record<string, any>) => unknown;

const SUBS = new WeakMap<Function, { owner: Model; key: string }>();
let host: Host | undefined;

function styled(next: Host) {
  host = next;
}

function rendered(instance: Component, render: Function, props: Record<string, any>) {
  return host ? host(instance, render, props) : render.call(instance, props);
}

function subcomponent(fn: Function, owner: Model, key: string) {
  SUBS.set(fn, { owner, key });
}

export { SUBS, rendered, styled, subcomponent };
