import { Component, Context, unbind } from '@expressive/mvc';
import { placement } from '@expressive/mvc/host';
import { watch } from '@expressive/mvc/observable';

import { resolve } from '../node/loader';
import { isVNode } from '../node/vnode';
import type { Key, Node as RenderNode, VNode } from '../node/vnode';
import { componentProps, placed } from '../style/claim';
import type { Appearance } from '../style/claim';
import { call, enter } from '../core/adapter';
import { inserted } from './commits';
import { enclose, makeScope, range } from './fiber';
import type { Boundary, Fiber, Placement } from './fiber';
import { latest, track, untrack } from '../core/hot';
import { complete } from './mount';
import { attempt, passiveRender } from './render';
import { claim as dequeue, schedule, settle as absorb, transition } from '../core/scheduler';
import { consume, observe } from '../core/appearance';
import { isThenable } from '../node/kind';


const PLACED = new WeakMap<Component, Promise<void>>();
let installed = false;

function own(Type: new (props: unknown) => Component, props: unknown, placed: Promise<void>) {
  if (!installed) {
    Component.on({ setup: (self) => PLACED.get(self) });
    installed = true;
  }

  const instance = new Type(props);

  PLACED.set(instance, placed);
  return instance;
}

function mountFunction(value: VNode, parent: globalThis.Node, before: globalThis.Node | null, context: Context, boundary?: Boundary, appearance?: Appearance) {
  const fiber = range('function', parent, before, context);
  const resolved = componentProps(value.type, value.props, appearance);
  fiber.key = value.key;
  fiber.type = value.type;
  fiber.props = observe(resolved.props);
  fiber.dev = value.source;
  fiber.boundary = boundary;
  fiber.appearance = resolved.appearance;
  fiber.scope = makeScope(context, (passive) => run(fiber, passive));
  fiber.render = () => enter(fiber.scope!, () => {
    const type = latest(fiber.type as Function);
    return resolve(type, fiber.props!, () => call(type, fiber.props));
  });
  track(fiber.type as Function, fiber.scope);
  probing(fiber);

  return complete(fiber, () => {
    run(fiber, passiveRender);
  });
}

function mountOwnedComponent(
  value: VNode,
  parent: globalThis.Node,
  before: globalThis.Node | null,
  context: Context,
  boundary?: Boundary,
  appearance?: Appearance
) {
  const resolved = componentProps(value.type, value.props, appearance);
  const Type = value.type as new (props: unknown) => Component;
  const props = observe(resolved.props);
  let place!: () => void;
  const instance = own(Type, props, new Promise<void>((resolve) => (place = resolve)));

  return mountComponent(instance, parent, before, context, boundary, resolved.appearance, true, value.key, props, place, value.source);
}

function mountComponent(
  instance: Component,
  parent: globalThis.Node,
  before: globalThis.Node | null,
  context: Context,
  inherited?: Boundary,
  appearance?: Appearance,
  owned = false,
  key?: Key,
  props: Record<string, any> = instance.props,
  place?: () => void,
  dev?: object
) {
  const fiber = range('component', parent, before, context);
  fiber.dev = dev;
  const childContext = context.push(instance, owned ? () => instance.set(null) : undefined);
  const element = (owned ? props : {}) as Placement;
  const placed = placement(instance);
  const { fallback } = instance;
  const ownBoundary: Boundary | undefined = placed ? inherited : fallback !== undefined && fallback !== false || element.catch || instance.catch
    ? {
        catch: element.catch || instance.catch ? (error) => {
          const handler = owned && (fiber.props as Placement).catch;
          return (handler || instance.catch)!.call(instance, error, instance);
        } : undefined,
        fallback: () => instance.fallback,
        owner: fiber,
        parent: inherited
      }
    : inherited;

  fiber.boundary = ownBoundary;
  if (ownBoundary !== inherited) fiber.ownBoundary = ownBoundary;
  fiber.childContext = childContext;
  fiber.instance = instance;
  fiber.key = owned ? key : instance.key;
  fiber.type = instance.constructor;
  fiber.props = props;
  fiber.owned = owned;
  fiber.appearance = appearance;
  const given = members(instance, props);
  fiber.scope = makeScope(given || childContext, (passive) => run(fiber, passive));
  fiber.render = () => enter(fiber.scope!, () => {
    const current = fiber.value as Component;
    const placed = placement(current);
    const props = fiber.owned ? fiber.props : current.props;
    if (members(current, props as Record<string, any>) !== given) throw new Error(CHANGED);
    return unbind(current.render).call(current, placed ? { ...props, children: placed.children } : props);
  });
  probing(fiber);

  let first = true;
  let proxy = instance;
  fiber.release = watch(instance, (current, events) => {
    const { applied, scope } = fiber;

    proxy = current;
    fiber.applied = undefined;

    if (!first && scope!.active) {
      if (applied && events.includes('props')) transition(() => schedule(scope!));
      else schedule(scope!);
    }

    first = false;
  }, undefined, transition);

  Object.defineProperty(fiber, 'value', { get: () => proxy });
  try {
    complete(fiber, () => {
      run(fiber, passiveRender);
    });
  } finally {
    if (owned && !fiber.dead) inserted(fiber, place!);
  }

  return fiber;
}

const CHANGED = '<Component for> cannot change to, from or between contexts - key the element by the context to remount it.';

function members(instance: Component, props: Record<string, any>) {
  const given = instance.constructor === Component && props.for;
  return given instanceof Context ? given : undefined;
}

function run(fiber: Fiber, passive: boolean) {
  const result = attempt(fiber, passive, fiber.render!);

  if (result !== true) return result;
}

function probing(fiber: Fiber) {
  const scope = fiber.scope!;

  scope.empty = () => !fiber.children.length;
  scope.enclosed = (into) => enclose(fiber, into);
  scope.probe = () => {
    try {
      scope.probed = { output: consume(fiber, fiber.render!) };
    } catch (thrown) {
      if (isThenable(thrown)) return thrown;
    }
  };
}

function patchFunction(fiber: Fiber, value: VNode, appearance?: Appearance) {
  const resolved = componentProps(value.type, value.props, appearance);
  if (fiber.type !== value.type) {
    untrack(fiber.type as Function, fiber.scope!);
    fiber.type = value.type;
    track(fiber.type as Function, fiber.scope!);
  }
  fiber.appearance = resolved.appearance;
  fiber.props = observe(resolved.props);
  fiber.dev = value.source;
  rerun(fiber, () => run(fiber, passiveRender));
}

function patchComponent(fiber: Fiber, value: RenderNode, appearance?: Appearance) {
  const resolved = isVNode(value)
    ? componentProps(value.type, value.props, appearance)
    : { appearance: placed(appearance), props: fiber.instance!.props };
  fiber.appearance = resolved.appearance;
  const props = isVNode(value) ? observe(resolved.props) : resolved.props;
  if (isVNode(value)) fiber.dev = value.source;
  if (isVNode(value) && props !== fiber.props) {
    const instance = fiber.instance!;
    if (passiveRender) fiber.applied = true;
    (instance as any).props = props;
  }
  fiber.props = props;
  rerun(fiber, () => run(fiber, passiveRender));
}

function rerun(fiber: Fiber, run: () => void) {
  dequeue(fiber.scope!);
  run();
  absorb(fiber.scope!);
}

function unmountComponent(fiber: Fiber) {
  fiber.childContext?.pop();
}


export { mountComponent, mountFunction, mountOwnedComponent, own, patchComponent, patchFunction, unmountComponent };
