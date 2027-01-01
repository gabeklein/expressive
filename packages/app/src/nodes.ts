import { ContentView, LayoutBase, TextBase, View } from '@nativescript/core';
import type { Label } from '@nativescript/core';

import { bodyOf, create, fit } from './tags';

type Kind = 1 | 3 | 8 | 11;

class NativeNode {
  parentNode: NativeNode | null = null;
  childNodes: NativeNode[] = [];

  constructor(
    readonly nodeType: Kind,
    private value: string | null = null,
    readonly view?: View,
    /** The view its children go in. */
    readonly body = view
  ) {}

  get nodeValue() {
    return this.value;
  }

  set nodeValue(value: string | null) {
    this.value = value;

    const label = labels.get(this);

    if (label) label.text = value!;
    syncText(this.parentNode);
  }

  get data() {
    return this.value;
  }

  get nextSibling(): NativeNode | null {
    const siblings = this.parentNode?.childNodes;
    return siblings ? siblings[siblings.indexOf(this) + 1] || null : null;
  }

  get firstChild() {
    return this.childNodes[0] || null;
  }

  getRootNode(): NativeNode {
    let node: NativeNode = this;
    while (node.parentNode) node = node.parentNode;
    return node;
  }

  insertBefore<T extends NativeNode>(node: T, before: NativeNode | null): T {
    if (node.nodeType == 11) {
      for (const child of [...node.childNodes]) this.insertBefore(child, before);
      return node;
    }

    node.remove();

    const at = before ? this.childNodes.indexOf(before) : -1;

    if (at < 0) this.childNodes.push(node);
    else this.childNodes.splice(at, 0, node);

    node.parentNode = this;
    attach(this, node);
    return node;
  }

  appendChild<T extends NativeNode>(node: T) {
    return this.insertBefore(node, null);
  }

  append(...nodes: NativeNode[]) {
    for (const node of nodes) this.insertBefore(node, null);
  }

  prepend(...nodes: NativeNode[]) {
    const first = this.firstChild;
    for (const node of nodes) this.insertBefore(node, first);
  }

  remove() {
    const parent = this.parentNode;
    if (!parent) return;

    const view = parent.body;
    const own = this.view || labels.get(this);

    if (view instanceof LayoutBase && own?.parent === view) view.removeChild(own);

    parent.childNodes.splice(parent.childNodes.indexOf(this), 1);
    this.parentNode = null;
    syncText(parent);
    syncContent(parent);
  }

  replaceChildren() {
    for (const child of [...this.childNodes]) child.remove();
  }
}

const labels = new WeakMap<NativeNode, Label>();
const pending = new WeakSet<NativeNode>();
const holding = new WeakSet<View>();
const elements = new WeakMap<View, NativeNode>();

function element(view: View) {
  let node = elements.get(view);

  if (!node) elements.set(view, (node = new NativeNode(1, null, view, bodyOf(view))));

  return node;
}

function hold(node: NativeNode) {
  pending.add(node);
  return node;
}

function release(node: NativeNode) {
  if (pending.delete(node) && node.parentNode) attach(node.parentNode, node);
}

function text(value: string) {
  return new NativeNode(3, value);
}

function marker(kind: string) {
  return new NativeNode(8, kind);
}

function fragment() {
  return new NativeNode(11);
}

function viewOf(node: NativeNode) {
  if (pending.has(node)) return;
  if (node.view) return node.view;
  if (node.nodeType == 3) return labelOf(node);
}

function labelOf(node: NativeNode) {
  let label = labels.get(node);

  if (!label) {
    labels.set(node, (label = create('text') as Label));
    label.text = node.nodeValue!;
  }

  return label;
}

function attach(parent: NativeNode, node: NativeNode) {
  const { body: view, childNodes } = parent;
  const own = view instanceof LayoutBase && viewOf(node);

  if (own) {
    const next = childNodes
      .slice(childNodes.indexOf(node) + 1)
      .map((sibling) => sibling.view || labels.get(sibling))
      .find((sibling) => sibling?.parent === view);

    view.insertChild(own, next ? view.getChildIndex(next) : view.getChildrenCount());
    fit(own);
  }

  if (__DEV__ && view instanceof TextBase && node.view && !pending.has(node)) console.warn('Text and buttons hold text alone - a view inside one is not shown.');

  syncText(parent);
  syncContent(parent);
}

function syncText(node: NativeNode | null) {
  const view = node?.view;

  if (!(view instanceof TextBase)) return;

  const { childNodes } = node!;

  if (childNodes.some((child) => child.nodeType == 3) || holding.has(view)) {
    holding.add(view);
    view.text = childNodes.map((child) => (child.nodeType == 3 ? child.nodeValue : '')).join('');
  }
}

function syncContent(node: NativeNode) {
  const { body: view } = node;

  if (!(view instanceof ContentView)) return;

  const child = node.childNodes.find((child) => !pending.has(child) && (child.view || child.nodeType == 3));
  const first = child ? viewOf(child)! : null;

  if (view.content !== first) view.content = first!;
}

export { NativeNode, element, fragment, hold, marker, release, text };
