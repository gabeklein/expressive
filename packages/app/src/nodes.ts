import { ContentView, Label, LayoutBase, TextBase, View } from '@nativescript/core';

type Kind = 1 | 3 | 8 | 11;

class NativeNode {
  parentNode: NativeNode | null = null;
  childNodes: NativeNode[] = [];

  constructor(
    readonly nodeType: Kind,
    private value: string | null = null,
    readonly view?: View
  ) {}

  get nodeValue() {
    return this.value;
  }

  set nodeValue(value: string | null) {
    this.value = value;

    const label = labels.get(this);

    if (label) label.text = value!;
    sync(this.parentNode);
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
    sync(this);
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

    parent.childNodes.splice(parent.childNodes.indexOf(this), 1);
    this.parentNode = null;
    sync(parent);
  }

  replaceChildren() {
    for (const child of [...this.childNodes]) child.remove();
  }
}

const labels = new WeakMap<NativeNode, Label>();
const holding = new WeakSet<View>();

function element(view: View) {
  return new NativeNode(1, null, view);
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

function viewOf(node: NativeNode): View[] {
  if (node.view) return [node.view];
  if (node.nodeType == 3) return [labelOf(node)];
  return [];
}

function labelOf(node: NativeNode) {
  let label = labels.get(node);

  if (!label) {
    labels.set(node, (label = new Label()));
    label.text = node.nodeValue!;
  }

  return label;
}

function sync(node: NativeNode | null) {
  const view = node?.view;

  if (!view) return;

  const { childNodes } = node;

  if (view instanceof TextBase) {
    if (childNodes.some((child) => child.nodeType == 3) || holding.has(view)) {
      holding.add(view);
      view.text = childNodes.map((child) => (child.nodeType == 3 ? child.nodeValue : '')).join('');
    }
    return;
  }

  const desired = childNodes.flatMap(viewOf);

  if (view instanceof LayoutBase) {
    desired.forEach((child, index) => {
      if (view.getChildAt(index) === child) return;
      if (child.parent === view) view.removeChild(child);
      view.insertChild(child, index);
    });

    while (view.getChildrenCount() > desired.length)
      view.removeChild(view.getChildAt(desired.length));
  }
  else if (view instanceof ContentView && view.content !== desired[0])
    view.content = desired[0] || null!;
}

export { NativeNode, element, fragment, marker, text };
