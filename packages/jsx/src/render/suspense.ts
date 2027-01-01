import { isThenable } from '../node/kind';
import { attach, fragment } from './commits';
import { enclose, move, moveRange, range } from './fiber';
import { hydrationOf } from './host';
import type { Boundary, Fiber } from './fiber';
import { unmountFiber } from './mount';
import { place } from './portal';
import { reconcile } from './reconcile';
import { depth, pass } from './render';
import { release, schedule, seal, take, transition } from '../core/scheduler';
import { activeRoot, within } from './host';

const dirty = new Set<Boundary>();
const stashes = new WeakMap<globalThis.Node, Fiber>();
const parkings = new WeakSet<globalThis.Node>();
let holding: { thrown: unknown; fiber?: Fiber; handler?: Boundary } | undefined;
let settling = false;
const REDIRECT = Symbol.for('@expressive/router#redirect');
const HOLD = Symbol.for('@expressive/router#hold-redirect');

type Branded = { [key: symbol]: unknown };

function park(fiber: Fiber) {
  const parking = fragment(activeRoot());

  withdraw([fiber]);
  parkings.add(parking);
  fiber.parked = true;
  move(fiber, parking, null);
}

function hold(fiber: Fiber, error: unknown) {
  if (!holding || error !== holding.thrown) return false;

  park(fiber);
  holding.fiber = fiber;
  return true;
}

function gather(error: unknown, next: Fiber[], old: Fiber[]) {
  if (!holding || error !== holding.thrown) return;

  for (const fiber of next) if (!old.includes(fiber)) park(fiber);
  if (holding.fiber) next.push(holding.fiber);
  holding.fiber = undefined;
}

/** The node `parent` stands in for - the live parent when content mounts into a suspended stash. */
function hostOf(parent: globalThis.Node) {
  let host = parent;

  for (let owner = stashes.get(host); owner; owner = stashes.get(host))
    host = owner.portalContainer || owner.end.parentNode!;

  return host;
}

function wait(fiber: Fiber, boundary: Boundary) {
  if (fiber.waitingOn !== boundary) unwait(fiber);

  fiber.waitingOn = boundary;
  (boundary.waiting ||= new Set()).add(fiber);
  dirty.add(boundary);
}

function unwait(fiber: Fiber) {
  const boundary = fiber.waitingOn;

  if (!boundary) return;

  fiber.waitingOn = undefined;
  boundary.waiting!.delete(fiber);
  if (!boundary.owner!.dead) dirty.add(boundary);
}

function settle() {
  if (settling) return;
  settling = true;

  try {
    for (const boundary of dirty) {
      dirty.delete(boundary);

      const owner = boundary.owner!;
      const waiting = [...boundary.waiting || []].some((fiber) => !covered(fiber, boundary));

      if (owner.dead || waiting == !!owner.stash) continue;

      waiting ? hide(owner, boundary) : reveal(owner);
      recheck(boundary);
    }
  } finally {
    settling = false;
  }
}

/** Settle the boundaries above again - what one shows decides which waits count for them. */
function recheck(boundary: Boundary) {
  for (let above = boundary.parent; above; above = above.parent) dirty.add(above);
}

/** Whether a boundary below `boundary` shows a fallback in place of suspended content. A caught error is always `boundary`'s to show. */
function covered(fiber: Fiber, boundary: Boundary) {
  if (fiber.handled === boundary) return;

  for (let below = fiber.boundary; below && below !== boundary; below = below.parent)
    if (below.owner!.stash && below.fallback!() !== false) return true;
}

function hide(owner: Fiber, boundary: Boundary) {
  const stash = fragment(owner.root!);

  for (const child of owner.children) move(child, stash, null);

  withdraw(owner.children);
  stashes.set(stash, owner);

  owner.stash = stash;
  owner.placeholder = within(owner.root!, () => range('fragment', owner.end.parentNode!, owner.end, owner.childContext!));
  draw(owner, boundary);
}

/** Take portals in `fibers` off the page. */
function withdraw(fibers: Fiber[]) {
  for (const portal of portals(fibers).filter((each) => !each.hidden)) {
    moveRange(portal.portalStart!, portal.portalEnd!, conceal(portal));
    portal.root!.host.portaled?.(portal, false);
  }
}

/** Put portals in `fibers` on the page in order, unless what is around them is still off it. */
function expose(fibers: Fiber[]) {
  if (!fibers.length || concealed(fibers[0].end)) return;

  withdraw(fibers);

  for (const portal of portals(fibers)) {
    const content = portal.hidden!;

    portal.hidden = undefined;
    place(portal, content);
    attach(content);
    portal.root!.host.portaled?.(portal, false);
  }
}

/** Give a portal somewhere off the page to render into. */
function conceal(portal: Fiber) {
  const content = portal.hidden = fragment(portal.root!);

  stashes.set(content, portal);

  return content;
}

/** Whether a node is in content a boundary has hidden, or that waits to show. */
function concealed(node: globalThis.Node) {
  let top = node;

  while (top.parentNode) top = top.parentNode;

  return stashes.has(top) || parkings.has(top);
}

function draw(owner: Fiber, boundary: Boundary) {
  if (owner.root!.waiting) return;

  within(owner.root!, () => reconcile(owner.placeholder!, boundary.fallback!(), owner.childContext!, boundary.parent));
}

function reveal(owner: Fiber) {
  unmountFiber(owner.placeholder!);
  owner.end.parentNode!.insertBefore(owner.stash!, owner.end);
  attach(owner.stash!);

  owner.placeholder = undefined;
  owner.stash = undefined;

  expose(owner.children);
}

/** Portals in what fibers show - in a fallback alone, while that shows, and in nothing parked. */
function portals(fibers: Fiber[]): Fiber[] {
  return fibers.filter((each) => !each.parked).flatMap((each) => [
    ...(each.kind == 'portal' ? [each] : []),
    ...portals(each.placeholder ? [each.placeholder] : each.children)
  ]);
}

function suspend(fiber: Fiber, thrown: unknown, passive: boolean, empty: boolean) {
  let boundary = fiber.boundary;

  for (let above = boundary; above; above = above.parent)
    if (above.fallback?.() !== false) {
      boundary = above;
      break;
    }

  if (isThenable(thrown)) {
    const kept = !fiber.children.length && hydrationOf().keep(fiber.start, fiber.end);

    if (kept) fiber.dehydrated = true;
    else if (!boundary) throw thrown;
    if (passive && empty && depth > 1) {
      if (holding?.thrown !== thrown) holding = { thrown };
      throw thrown;
    }

    holding = undefined;
    if (!passive && !kept) wait(fiber, boundary!);

    const scope = fiber.scope!;
    let held = passive ? take(scope) : scope.holds;

    scope.holds = undefined;

    const waiting = fiber.root?.waiting;
    let done: (() => void) | undefined;
    const entry = waiting && new Promise<void>((resolve) => done = resolve);
    const clear = () => {
      waiting?.delete(entry!);
      done?.();
      fiber.suspended!.delete(clear);
      release(held);
      held = undefined;
    };

    (fiber.suspended ||= new Set()).add(clear);
    waiting?.add(entry!);

    const resume = (retry: () => void) => {
      fiber.suspended!.delete(clear);
      if (!scope.active) return clear();
      if (held) (scope.holds ||= []).push(...held);
      held = undefined;
      if (waiting) setTimeout(() => {
        waiting.delete(entry!);
        done!();
        if (scope.active) retry();
      });
      else retry();
    };

    thrown.then(
      () => resume(() => passive ? transition(() => schedule(scope)) : schedule(scope)),
      (error) => resume(() => pass(() => recover(fiber, error, fiber.boundary)))
    );
    return thrown;
  }

  return recover(fiber, thrown, fiber.boundary, passive, empty);
}

function descendants(fiber: Fiber): number {
  return fiber.children.reduce((count, child) => count + 1 + descendants(child), 0);
}

function recover(fiber: Fiber, thrown: unknown, boundary: Boundary | undefined, passive = false, empty = false): PromiseLike<unknown> | void {
  const error = thrown instanceof Error ? thrown : new Error(String(thrown));
  const propagated = holding?.thrown === thrown ? holding!.handler : undefined;

  if (propagated) {
    boundary = propagated;
    holding = undefined;
  }
  else if (fiber.root?.waiting) {
    const reached = descendants(fiber);

    if (fiber.retried && reached <= fiber.reached!) boundary = fiber.handled!.parent;

    fiber.reached = reached;
    fiber.retried = undefined;
  }

  while (boundary && !boundary.catch) boundary = boundary.parent;

  if (!boundary) throw error;

  seal(fiber.scope!, enclose({ children: fiber.children } as Fiber, new Set()));

  const handler = boundary;
  let heldCatch = passive && redirects(error, handler);

  if (heldCatch && depth > 1) {
    if (empty) {
      holding = { thrown, handler };
      throw thrown;
    }

    heldCatch = false;
  }

  const token = {};

  if (!heldCatch) wait(fiber, handler);
  fiber.recovering = token;

  fiber.handled = handler;

  const caught = Promise.resolve(handler.catch!(error));
  const waiting = fiber.root?.waiting;
  const done = () => waiting!.delete(caught);

  if (waiting) {
    waiting.add(caught);
    caught.then(done, done);
  }

  if (!heldCatch && handler.owner!.placeholder && !handler.owner!.dead) {
    draw(handler.owner!, handler);
    recheck(handler);
  }

  const scope = fiber.scope!;
  let held = heldCatch ? scope.holds : undefined;
  const clear = () => {
    fiber.suspended!.delete(clear);
    release(held);
    held = undefined;
  };

  if (heldCatch) scope.holds = undefined;
  (fiber.suspended ||= new Set()).add(clear);

  caught.then(
    () => {
      if (fiber.recovering !== token) return clear();
      fiber.recovering = undefined;
      if (!scope.active || fiber.retried) return clear();
      fiber.retried = true;
      fiber.suspended!.delete(clear);
      if (held) (scope.holds ||= []).push(...held);
      heldCatch ? transition(() => schedule(scope)) : schedule(scope);
    },
    (next) => {
      clear();
      if (fiber.recovering === token && scope.active) pass(() => recover(fiber, next, handler.parent));
    }
  );

  if (heldCatch) return caught;
}

function redirects(error: Error, handler: Boundary) {
  return !!(error as Error & Branded)[REDIRECT] && !!(handler.owner!.instance as Branded | undefined)?.[HOLD];
}


export { conceal, concealed, expose, gather, hold, hostOf, settle, suspend, unwait };
