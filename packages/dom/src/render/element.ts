import { afterPass, afterFlush, hostOf, inserted, unmountFiber } from '@expressive/jsx';
import { activeDocument } from '../host';
import { adopt, adopted, touch } from '../hydrate';
import { applyClaim } from '../style';
import { ALIASES, SVG, isEvent, isStringified } from '../tags';
import type { Claim, Fiber, VNode } from '@expressive/jsx';

const CONTROLS = ['checked', 'value'];
const CONTENT = ['dangerouslySetInnerHTML', 'innerHTML', 'innerText', 'textContent'];
const controlled = new WeakMap<Element, Fiber>();
const attached = new WeakMap<Fiber, unknown>();
const restoring = new WeakSet<Document | ShadowRoot>();
/** Fields left as typed until a deferred render writes their props, or the navigation their events began settles. */
const awaiting = new WeakMap<Fiber, Wait>();
const mounting = new WeakMap<Fiber, boolean>();
const LATEST = Symbol.for('@expressive/url#latest');

/** What url notes of the latest navigation - when it began, and a promise of it settled. */
interface Navigation {
  at: number;
  done: Promise<void>;
}

/** Dropping `fiber` ends it - a navigation that never settles then holds on to no field. */
interface Wait {
  fiber?: Fiber;
  done?: Promise<unknown>;
}

function mountElement(fiber: Fiber, value: VNode, parent: globalThis.Node, before: globalThis.Node | null) {
  const tag = value.type as string;
  const host = hostOf(parent) as Element;
  const namespace = tag == 'svg' || host.namespaceURI == SVG && host.localName != 'foreignObject' ? SVG : undefined;
  const element = adopt(
    parent,
    before,
    () => namespace ? activeDocument().createElementNS(SVG, tag) : activeDocument().createElement(tag),
    (node) => node.nodeType == 1 && (node as Element).localName == tag && ((node as Element).namespaceURI == SVG) == !!namespace
  );
  fiber.events = new Map();

  const adopting = adopted(element);

  if (adopting) {
    prune(element, value.props);
    fiber.claimed = { className: element.getAttribute('class') || '', declarations: {} };
    if (tag != 'textarea' && !CONTENT.some((key) => key in value.props)) touch(element);
  }

  mounting.set(fiber, adopting);
  return element;
}

function attributeOf(key: string) {
  return ALIASES[key] || key;
}

function prune(element: Element, props: Record<string, any>) {
  const expected = new Set(['class', element.localName == 'option' ? 'selected' : 'class']);

  for (const key of Object.keys(props)) {
    const value = props[key];

    if (value == null || value === false || typeof value == 'function') continue;

    expected.add(attributeOf(key).toLowerCase());
    if (key == 'defaultValue' || key == 'defaultChecked') expected.add(key.slice(7).toLowerCase());
  }

  for (const name of element.getAttributeNames())
    if (name == 'style' || !expected.has(name.toLowerCase())) element.removeAttribute(name);
}

function patchProps(fiber: Fiber, value: VNode, previousClaim?: Claim) {
  const next = value.props as Record<string, any>;
  const element = fiber.start as Element;
  const adopting = mounting.get(fiber);
  const fresh = adopting === false;

  mounting.delete(fiber);

  if (fresh && (next.autofocus || next.autoFocus))
    inserted(fiber, () => {
      afterPass(() => element.isConnected && (element as HTMLElement).focus());
    });

  const previous = fiber.props!;
  const raw = 'dangerouslySetInnerHTML' in next;

  if (raw) {
    for (let index = fiber.children.length - 1; index >= 0; index--)
      unmountFiber(fiber.children[index]);
    fiber.children = [];
  }

  for (const key of Object.keys({ ...previous, ...next })) {
    if (key[0] == '_' || key == 'children' || key == 'className' || key == 'key' || key == 'ref' || key == 'style' || CONTROLS.includes(key)) continue;
    if (previous[key] === next[key]) continue;
    if (adopting && unchanged(element, key, next[key])) continue;
    patchProp(fiber, element, key, previous[key], next[key]);
  }

  applyClaim(element, previousClaim, fiber.claimed!);

  return !raw;
}

function settleProps(fiber: Fiber, value: VNode, previous: Record<string, any>) {
  const next = value.props as Record<string, any>;
  const element = fiber.start as Element;

  release(fiber);

  for (const key of CONTROLS) {
    const value = next[key];
    const live = (element as any)[key];
    const differs = value == null || !(key in element)
      ? previous[key] !== value
      : key == 'value' ? String(live) !== String(value) : live !== value;

    if (differs) patchProp(fiber, element, key, previous[key], value);
  }

  if (CONTROLS.some((key) => next[key] != null)) {
    const root = fiber.root!.target!;

    controlled.set(element, fiber);

    if (!restoring.has(root)) {
      restoring.add(root);
      root.addEventListener('input', restoreTarget);
      root.addEventListener('change', restoreTarget);
    }
  }

  if (previous.ref !== next.ref) patchProp(fiber, element, 'ref', previous.ref, next.ref);
}

function patchProp(fiber: Fiber, element: Element, key: string, previous: any, next: any) {
  if (key == 'ref') {
    detachRef(fiber);
    inserted(fiber, () => {
      if (fiber.props!.ref !== next) return;
      attached.set(fiber, next);
      applyRef(next, element);
    });
    return;
  }

  if (key == 'dangerouslySetInnerHTML') {
    element.innerHTML = next?.__html || '';
    return;
  }

  if (isEvent(key)) {
    const capture = key.endsWith('Capture');
    const lower = (capture ? key.slice(2, -7) : key.slice(2)).toLowerCase();
    const name = lower == 'doubleclick' ? 'dblclick' : lower;
    const id = `${name}:${capture}`;
    const current = fiber.events!.get(id);

    if (current) element.removeEventListener(name, current, capture);
    if (typeof next == 'function') {
      fiber.events!.set(id, next);
      element.addEventListener(name, next, capture);
    } else fiber.events!.delete(id);
    return;
  }

  const name = attributeOf(key);

  if (isStringified(key) && next != null) {
    element.setAttribute(name, String(next));
    return;
  }

  if (next === null || next === undefined || next === false) {
    if (key in element && typeof (element as any)[key] != 'function')
      try {
        const current = (element as any)[key];
        (element as any)[key] = typeof current == 'boolean'
          ? false
          : typeof current == 'number'
            ? 0
            : '';
      } catch {}
    element.removeAttribute(element.namespaceURI === SVG ? name.toLowerCase() : name);
    element.removeAttribute(name);
    return;
  }

  if (key in element && (element.namespaceURI !== SVG || settable(element, key)))
    try {
      (element as any)[key] = next;
      return;
    } catch {}

  element.setAttribute(name, next === true ? '' : String(next));
}

function unchanged(element: Element, key: string, value: unknown) {
  return (typeof value == 'string' || typeof value == 'number') && element.getAttribute(attributeOf(key)) === String(value);
}

function restoreTarget(event: Event) {
  const element = event.target as HTMLInputElement;
  const fiber = controlled.get(element);

  if (fiber && event.type == settles(fiber.props!, element))
    queueMicrotask(() => afterFlush(() => restore(fiber, begun(event))));
}

function settles(props: Record<string, any>, element: HTMLInputElement) {
  if (props.onInput) return 'input';
  if (props.onChange) return 'change';
  return element.type == 'checkbox' || element.type == 'radio' || element.localName == 'select' ? 'change' : 'input';
}

/** The navigation an event began. */
function begun(event: Event): Navigation | undefined {
  const latest = (globalThis as any)[LATEST];

  return latest?.at >= event.timeStamp ? latest : undefined;
}

/** Put a field back after an event, unless it waits on a render or `navigation`. */
function restore(fiber: Fiber, navigation?: Navigation) {
  const queued = queuedFor(fiber);

  if (!stale(fiber).length) {
    if (!queued.length) release(fiber);
  }
  else if (navigation) wait(fiber, navigation);
  else if (queued.includes('passive')) awaiting.set(fiber, awaiting.get(fiber) || { fiber });
  else if (!awaiting.has(fiber)) putBack(fiber);
}

/** Leave a field as typed until `navigation` and any it waits on already settle - one may apply its work later, so no render need be queued yet. */
function wait(fiber: Fiber, navigation: Navigation) {
  const done = Promise.all([awaiting.get(fiber)?.done, navigation.done]);
  const next: Wait = { fiber, done };

  release(fiber);
  awaiting.set(fiber, next);

  void done.then(() => afterFlush(() => {
    const { fiber } = next;

    if (!fiber || queuedFor(fiber).length) return;

    release(fiber);
    putBack(fiber);
  }));
}

function release(fiber: Fiber) {
  const last = awaiting.get(fiber);

  if (last) last.fiber = undefined;
  awaiting.delete(fiber);
}

function putBack(fiber: Fiber) {
  for (const key of stale(fiber)) (fiber.start as any)[key] = fiber.props![key];
}

/** Props of a field it does not show. */
function stale(fiber: Fiber) {
  const element = fiber.start as any;

  return CONTROLS.filter((key) => {
    const value = fiber.props![key];

    return value != null && !fiber.dead && (key == 'value' ? String(element.value) !== String(value) : element[key] !== value);
  });
}

/** How the components an element's props come from are queued to render, where they are - the one which wrote it, the one which wrote that, and so on. */
function queuedFor(fiber: Fiber) {
  const queued = [];

  for (let each = fiber.appearance?.author as Fiber | undefined; each; each = each.appearance?.author as Fiber | undefined)
    if (each.scope?.queued) queued.push(each.scope.queued);

  return queued;
}

function settable(element: Element, key: string) {
  let target: object = element;
  let descriptor: PropertyDescriptor | undefined;

  while (!(descriptor = Object.getOwnPropertyDescriptor(target, key)))
    target = Object.getPrototypeOf(target);

  return !!(descriptor.set || descriptor.writable);
}

function applyRef(ref: unknown, value: Element | null) {
  if (typeof ref == 'function') ref(value);
  else if (ref && typeof ref == 'object' && 'current' in ref) (ref as { current: Element | null }).current = value;
}

function detachRef(fiber: Fiber) {
  applyRef(attached.get(fiber), null);
  attached.delete(fiber);
}

function unmountElement(fiber: Fiber) {
  release(fiber);
  detachRef(fiber);
  for (const [id, listener] of fiber.events!) {
    const [name, capture] = id.split(':');
    (fiber.start as Element).removeEventListener(name, listener, capture === 'true');
  }
}

export { mountElement, patchProps, settleProps, unmountElement };
