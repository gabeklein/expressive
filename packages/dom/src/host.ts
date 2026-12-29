import { Fragment, LEAD, PORTAL, activeRoot, documentOf, hostOf, hydrate as hydrateWith, isVNode, render as renderWith, vnode } from '@expressive/jsx';
import type { Container, Host, RenderNode, StyleTarget, VNode } from '@expressive/jsx';

import { offstage, portaled } from './head';
import { hydration } from './hydrate';
import { mountElement, patchProps, settleProps, unmountElement } from './render/element';
import { stylesOf } from './style';
import { SVG, isDocument, isHoisted } from './tags';

const dom: Host = {
  target: targetOf,
  styles: stylesOf,
  text: (root, value) => documentOf(root.target!).createTextNode(value),
  marker: (root, kind) => documentOf(root.target!).createComment(kind),
  fragment: (root) => documentOf(root.target!).createDocumentFragment(),
  mount: mountElement,
  patch: patchProps,
  settle: settleProps,
  unmount: unmountElement,
  hoist,
  hydration,
  locate,
  portaled
};

/**
 * Mount a node into a container and return its unmount.
 *
 * Replaces the container's children and any root rendered there before. Unmount is idempotent.
 * A throw during the first render unmounts what it built, then propagates.
 */
function render(node: RenderNode, container: Container): () => void {
  return renderWith(node, container, dom);
}

/**
 * Mount a node over `renderToString` markup in the container, adopting its nodes.
 *
 * Nodes the render does not claim are removed.
 * Mismatched nodes are replaced where they differ. A subtree that suspends keeps its server markup until it renders.
 * Returns the unmount, as `render()` does.
 */
function hydrate(node: RenderNode, container: Container): () => void {
  return hydrateWith(node, container, dom);
}

/** A container's style target - its shadow root, else its document. */
function targetOf(container: globalThis.Node): StyleTarget {
  const root = container.getRootNode();

  return root.nodeType == 9 || isShadowRoot(root) ? root as StyleTarget : container.ownerDocument!;
}

function isShadowRoot(node: globalThis.Node): node is ShadowRoot {
  return node.nodeType == 11 && 'host' in node;
}

/** The document the rendering root lives in. */
function activeDocument() {
  return documentOf(activeRoot().container);
}

/** Send a top-level `<title>`, `<meta>` or `<link>` to the document head, as a portal. */
function hoist(value: RenderNode, parent: globalThis.Node): RenderNode {
  if (!isVNode(value)) return value;
  if (isDocument(value.type)) return unwrap(value, parent);
  if (!isHoisted(value.type, value.props)) return value;

  const host = hostOf(parent) as Element;

  if (host.closest?.('head') || isShadowRoot(host.getRootNode())) return value;
  if (host.namespaceURI == SVG && host.localName != 'foreignObject') return value;

  return vnode(PORTAL, { into: activeDocument().head, children: value, [LEAD]: value.type == 'title' }, value.key);
}

/** Below a container, `<html>`, `<head>` and `<body>` stand for the document's own: their content renders in place, the head's off the page but for what it hoists. */
function unwrap(value: VNode, parent: globalThis.Node): RenderNode {
  const { children, ...props } = value.props as Record<string, any>;
  const into = offstage(activeDocument());
  const host = hostOf(parent) as Element;

  if (host.nodeType == 9 || host.localName == 'html' || host === into as globalThis.Node) return value;
  if (value.type == 'head') return vnode(PORTAL, { into, children }, value.key);

  return vnode(Fragment, { children: [vnode(PORTAL, { into, children: vnode(value.type, props) }), children] }, value.key);
}

function locate(into: string, parent: globalThis.Node): Container {
  const root = parent.getRootNode();
  const found = [...activeDocument().querySelectorAll(into)];

  if (root.nodeType == 11) found.push(...(root as DocumentFragment).querySelectorAll(into));

  if (found.length != 1)
    throw new Error(`Portal target "${into}" ${found.length ? 'is ambiguous' : 'was not found'}.`);

  return found[0];
}

export { activeDocument, dom, hydrate, render };
