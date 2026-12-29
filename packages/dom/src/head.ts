import { LEAD, activeRoot, afterPass } from '@expressive/jsx';
import type { Fiber } from '@expressive/jsx';

import { headKey } from './tags';

interface Head {
  /** Each mounted tag's portal, by the container it was rendered into. */
  tags: Map<Fiber, globalThis.Node>;
  /** Tags the document came with, out while one replaces them, by what holds their place. */
  defaults: Map<Element, Comment>;
  /** Server copies of stylesheets, each in the head until the client's, by it, loads or goes. */
  leaving: Map<Element, Element>;
  /** Tags mounted over the server's markup, until the pass ends. */
  adopting: Set<Fiber>;
  due?: boolean;
}

const RANGE = /^\/?(component|function|portal-root)$/;
/** Where each portal was rendered, by the start of its content. */
const anchors = new WeakMap<globalThis.Node, globalThis.Node>();
const heads = new WeakMap<globalThis.Node, Head>();

const elementOf = (fiber: Fiber) => fiber.children[0]?.start as Element;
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

/** By place in the document - none between separate trees, which leaves tags as they mounted. */
function order(a: globalThis.Node, b: globalThis.Node) {
  const position = a.compareDocumentPosition(b);

  return position & 1 ? 0 : position & 4 ? -1 : position && 1;
}

/** Of tags saying the same thing, those of the innermost component. */
function innermost(tags: Fiber[]) {
  const ranked = tags
    .map((fiber) => ({ fiber, spot: fiber.start, ...positionOf(fiber.start) }))
    .sort((a, b) => order(a.place, b.place) || order(a.from, b.from) || order(a.spot, b.spot));
  const last = ranked[ranked.length - 1];

  return ranked.filter((tag) => tag == last || tag.from === last.from && elementOf(tag.fiber).localName != 'title').map((tag) => tag.fiber);
}

/** Keep the innermost component's tags for each key in the document, and the rest out of it. */
function arrange(head: Element, { adopting, defaults, leaving, tags }: Head) {
  const present = [...tags.keys()].filter((fiber) => fiber.portalStart!.parentNode === head);
  const own = new Set([...tags.keys()].map(elementOf));
  const said = new Map<string, Fiber[]>();
  const shown = new Set<Fiber>();

  for (const fiber of present) {
    const key = keyOf(elementOf(fiber));

    if (!key) shown.add(fiber);
    else if (fiber.start.getRootNode() === tags.get(fiber)!.getRootNode()) said.set(key, [...said.get(key) || [], fiber]);
  }

  for (const same of said.values())
    for (const fiber of same.length > 1 ? innermost(same) : same) shown.add(fiber);

  for (const [twin, element] of leaving)
    if (!own.has(element)) {
      twin.remove();
      leaving.delete(twin);
    }

  const others = new Set([...head.querySelectorAll('link, meta')].filter((each) => !own.has(each) && !leaving.has(each)).map((each) => each.outerHTML));

  for (const fiber of present) {
    const element = elementOf(fiber);

    if (!shown.has(fiber) || !adopting.has(fiber) && !keyOf(element) && others.has(element.outerHTML)) element.remove();
    else {
      if (element.parentNode !== head) head.insertBefore(element, fiber.portalEnd!);
      if (adopting.has(fiber)) retire(element, head, own, defaults, leaving);
    }
  }

  adopting.clear();

  for (const element of [...head.children]) {
    const key = keyOf(element);

    if (own.has(element) || !key || !said.has(key)) continue;

    const place = head.ownerDocument.createComment('');

    element.replaceWith(place);
    defaults.set(element, place);
  }

  for (const [element, place] of defaults)
    if (!said.has(keyOf(element)!)) {
      place.replaceWith(element);
      defaults.delete(element);
    }
}

/** Retire the server's copy of a head element once the client's mounts over it. */
function retire(element: Element, head: Element, own: Set<Element>, defaults: Map<Element, Comment>, leaving: Map<Element, Element>) {
  const twin = [...head.children, ...defaults.keys()].find((each) => !own.has(each) && each.outerHTML == element.outerHTML);

  if (!twin) return;

  const remove = () => {
    twin.remove();
    leaving.delete(twin);
  };

  if (/\bstylesheet\b/i.test(String(element.getAttribute('rel')))) {
    leaving.set(twin, element);
    element.addEventListener('load', remove, { once: true });
    element.addEventListener('error', remove, { once: true });
  }
  else {
    remove();
    defaults.get(twin)?.remove();
    defaults.delete(twin);
  }
}

const stages = new WeakMap<Document, DocumentFragment>();

/** Where a document's `<head>` content and stand-ins for its `<html>` and `<body>` render, off the page. */
function offstage(document: Document) {
  if (!stages.has(document)) stages.set(document, document.createDocumentFragment());

  return stages.get(document)!;
}

/** What stand-ins say of one of the document's own elements. */
interface Dressed {
  by: Set<Fiber>;
  /** What the element had for each attribute they say, `null` for none. */
  had: Map<string, string | null>;
  classes: string[];
}

const dressed = new WeakMap<Element, Dressed>();
const words = (value?: string | null) => value?.split(/\s+/).filter(Boolean) || [];

/** Give the document's own element what its stand-ins say, the innermost over the rest, putting back what it had for the rest. A class adds to those it has. What it has in common with them at first, the server wrote for them. */
function dress(fiber: Fiber) {
  const { localName, ownerDocument: document } = elementOf(fiber);
  const to = localName == 'html' ? document.documentElement : document.body;
  const state: Dressed = dressed.get(to) || { by: new Set(), had: new Map(), classes: [] };
  const { by, had } = state;
  const said = new Map<string, string>();

  dressed.set(to, state);
  fiber.dead ? by.delete(fiber) : by.add(fiber);

  for (const each of [...by].sort((a, b) => order(a.start, b.start)))
    for (const { name, value } of elementOf(each).attributes) said.set(name, value);

  for (const [name, value] of said) {
    if (had.has(name)) continue;

    const own = to.getAttribute(name);
    const written = words(value);

    if (name == 'class') had.set(name, words(own).filter((each) => !written.includes(each)).join(' ') || null);
    else had.set(name, own === value ? null : own);
  }

  for (const [name, value] of [...had]) {
    const next = said.has(name) ? said.get(name)! : value;

    if (name == 'class') {
      const classes = words(said.get(name));

      to.classList.remove(...state.classes.filter((each) => !classes.includes(each) && !words(value).includes(each)));
      to.classList.add(...classes);
      state.classes = classes;
      if (next === null && !to.classList.length) to.removeAttribute(name);
    }
    else if (next === null) to.removeAttribute(name);
    else if (to.getAttribute(name) !== next) to.setAttribute(name, next);

    if (!said.has(name)) had.delete(name);
  }
}

/** Count the tags under a `<head>` the server wrote as adopted - its content renders apart from the markup. */
function adopt(fiber: Fiber) {
  for (const child of fiber.children) {
    if (child.kind == 'portal') heads.get(child.portalContainer!)?.adopting.add(child);
    adopt(child);
  }
}

/** Follow a hoisted head element as it mounts, updates, hides and leaves. */
function portaled(fiber: Fiber, adopting: boolean) {
  anchors.set(fiber.portalStart!, fiber.start);

  if (!(LEAD in fiber.props!)) {
    if (fiber.portalContainer !== stages.get(fiber.start.ownerDocument!)) return;
    if (/^(html|body)$/.test(elementOf(fiber)?.localName)) dress(fiber);
    if (adopting) adopt(fiber);
    return;
  }

  const head = fiber.portalContainer as Element;
  const state: Head = heads.get(head) || { tags: new Map(), defaults: new Map(), leaving: new Map(), adopting: new Set() };
  const { tags } = state;

  heads.set(head, state);

  if (fiber.dead) tags.delete(fiber);
  else if (!tags.has(fiber)) {
    tags.set(fiber, activeRoot().container);
    if (adopting) state.adopting.add(fiber);
  }

  if (state.due) return;

  state.due = true;
  afterPass(() => {
    state.due = false;
    arrange(head, state);
  });
}

export { offstage, portaled };
