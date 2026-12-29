import { LEAD, activeRoot, afterPass } from '@expressive/jsx';
import type { Fiber } from '@expressive/jsx';

import { headKey } from './tags';

interface Head {
  /** Each mounted tag's portal, by the container it was rendered into. */
  tags: Map<Fiber, globalThis.Node>;
  /** Tags the document came with, out while one replaces them, by what holds their place. */
  defaults: Map<Element, Comment>;
  due?: boolean;
}

interface Tag {
  element: Element;
  from: globalThis.Node;
  key?: string;
  place: globalThis.Node;
  spot: globalThis.Node;
}

const RANGE = /^\/?(component|function|portal-root)$/;
/** Where each portal was rendered, by the start of its content. */
const anchors = new WeakMap<globalThis.Node, globalThis.Node>();
const heads = new WeakMap<globalThis.Node, Head>();

const elementOf = (fiber: Fiber) => fiber.children[0].start as Element;
const keyOf = (element: Element) => headKey(element.localName, (name) => element.getAttribute(name));

/**
 * Where a head element ranks: by `place`, then by `from`, the start of the component rendering it.
 *
 * They differ inside a component in a portal, which ranks where the portal was rendered.
 */
function positionOf(node: globalThis.Node) {
  let from: globalThis.Node | undefined;
  let place = node;
  let closed = 0;

  while (true) {
    const before = node.previousSibling;

    if (before) {
      node = before;
      if (node.nodeType != 8 || !RANGE.test((node as Comment).data)) continue;
      if ((node as Comment).data[0] == '/') closed++;
      else if (closed) closed--;
      else if (anchors.has(node)) {
        node = anchors.get(node)!;
        if (from) place = node;
      }
      else from ||= place = node;
    }
    else if (node.parentNode) {
      node = node.parentNode;
      closed = 0;
    }
    else return { from: from || node, place: from ? place : node };
  }
}

function order(a: globalThis.Node, b: globalThis.Node) {
  return a === b ? 0 : a.compareDocumentPosition(b) & 4 ? -1 : 1;
}

/** Keep the innermost component's tags for each key in the document, and the rest out of it. */
function arrange(head: Element, { defaults, tags }: Head) {
  const present = [...tags.keys()].filter((fiber) => fiber.portalStart!.parentNode === head);
  const own = new Set([...tags.keys()].map(elementOf));
  const shown = new Map<string, Tag[]>();
  const rendered = present
    .filter((fiber) => fiber.start.getRootNode() === tags.get(fiber)!.getRootNode())
    .map((fiber): Tag => ({ element: elementOf(fiber), spot: fiber.start, key: keyOf(elementOf(fiber)), ...positionOf(fiber.start) }))
    .sort((a, b) => order(a.place, b.place) || order(a.from, b.from) || order(a.spot, b.spot));

  for (const tag of rendered) {
    if (!tag.key) continue;

    const group = shown.get(tag.key);

    if (group && tag.key != 'title' && group[0].from === tag.from) group.push(tag);
    else shown.set(tag.key, [tag]);
  }

  for (const fiber of present) {
    const element = elementOf(fiber);
    const key = keyOf(element);
    const wins = !key || shown.get(key)?.some((tag) => tag.element === element);

    if (!wins) element.remove();
    else if (element.parentNode !== head) head.insertBefore(element, fiber.portalEnd!);
  }

  for (const element of [...head.children]) {
    const key = keyOf(element);

    if (own.has(element) || !key || !shown.has(key)) continue;

    const place = head.ownerDocument.createComment('');

    element.replaceWith(place);
    defaults.set(element, place);
  }

  for (const [element, place] of defaults)
    if (!shown.has(keyOf(element)!)) {
      place.replaceWith(element);
      defaults.delete(element);
    }
}

/** Retire the server's copy of a head element once the client's mounts over it. */
function retire(element: Element, head: Element, { defaults, tags }: Head) {
  const own = new Set([...tags.keys()].map(elementOf));
  const twin = [...head.children, ...defaults.keys()].find((each) => !own.has(each) && each.outerHTML == element.outerHTML);

  if (!twin) return;

  const remove = () => twin.remove();

  if (/\bstylesheet\b/i.test(String(element.getAttribute('rel')))) {
    element.addEventListener('load', remove, { once: true });
    element.addEventListener('error', remove, { once: true });
  }
  else {
    remove();
    defaults.get(twin)?.remove();
    defaults.delete(twin);
  }
}

/** Follow a hoisted head element as it mounts, updates, hides and leaves. */
function portaled(fiber: Fiber, adopting: boolean) {
  anchors.set(fiber.portalStart!, fiber.start);

  if (!(LEAD in fiber.props!)) return;

  const head = fiber.portalContainer as Element;
  const state: Head = heads.get(head) || { tags: new Map(), defaults: new Map() };
  const { tags } = state;

  heads.set(head, state);

  if (fiber.dead) tags.delete(fiber);
  else if (!tags.has(fiber)) {
    tags.set(fiber, activeRoot().container);
    if (adopting) retire(elementOf(fiber), head, state);
  }

  if (state.due) return;

  state.due = true;
  afterPass(() => {
    state.due = false;
    arrange(head, state);
  });
}

export { portaled };
