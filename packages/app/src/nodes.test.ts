import { ContentView, Image, Label, StackLayout } from '@nativescript/core';
import { expect, it, vi } from 'vitest';

import { children } from '../test.setup';
import { element, fragment, marker, text } from './nodes';

it('will mirror DOM node traversal', () => {
  const root = element(new StackLayout());
  const a = text('a');
  const b = marker('b');

  expect(root.firstChild).toBe(null);
  expect(a.nextSibling).toBe(null);

  root.append(a, b);

  expect(root.firstChild).toBe(a);
  expect(a.nextSibling).toBe(b);
  expect(b.nextSibling).toBe(null);
  expect(b.getRootNode()).toBe(root);
  expect(b.data).toBe('b');
});

it('will order views as nodes are inserted, moved and removed', () => {
  const layout = new StackLayout();
  const root = element(layout);
  const one = element(new Image());
  const two = element(new Image());
  const three = element(new Image());
  const group = fragment();

  group.appendChild(two);
  group.appendChild(three);
  root.appendChild(one);
  root.prepend(group);

  expect(children(layout)).toEqual([two.view, three.view, one.view]);

  root.insertBefore(one, two);
  expect(children(layout)).toEqual([one.view, two.view, three.view]);

  two.remove();
  two.remove();
  expect(children(layout)).toEqual([one.view, three.view]);

  root.replaceChildren();
  expect(children(layout)).toEqual([]);
});

it('will render text under a layout as labels', () => {
  const layout = new StackLayout();
  const root = element(layout);
  const node = text('hello');

  root.appendChild(node);

  const label = children(layout)[0] as Label;

  expect(label).toBeInstanceOf(Label);
  expect(label.text).toBe('hello');

  node.nodeValue = 'world';
  root.appendChild(text('again'));

  expect(label.text).toBe('world');
  expect(children(layout)[0]).toBe(label);
});

it('will join text under a text view', () => {
  const view = new Label();
  const root = element(view);
  const group = fragment();
  const first = text('one ');

  root.appendChild(first);
  group.appendChild(text('two'));
  root.appendChild(group);
  root.appendChild(marker('end'));

  expect(view.text).toBe('one two');

  first.remove();
  root.replaceChildren();
  expect(view.text).toBe('');
});

it('will leave text views it never filled', () => {
  const view = new Label();

  view.text = 'own';
  element(view).appendChild(element(new Image()));

  expect(view.text).toBe('own');
});

it('will set and clear the content of a content view', () => {
  const view = new ContentView();
  const root = element(view);
  const child = element(new Image());

  root.appendChild(child);
  root.appendChild(element(new Image()));
  expect(view.content).toBe(child.view);

  root.replaceChildren();
  expect(view.content).toBe(null);
});

it('will move a view between parents', () => {
  const content = element(new ContentView());
  const layout = element(new StackLayout());
  const child = element(new Image());

  content.appendChild(child);
  layout.appendChild(child);

  expect((content.view as ContentView).content).toBe(null);
  expect(children(layout.view!)).toEqual([child.view]);

  content.appendChild(child);
  expect(children(layout.view!)).toEqual([]);
});

it('will ignore children of views which hold none', () => {
  const root = element(new Image());

  root.appendChild(element(new Image()));
  text('loose').nodeValue = 'still loose';

  expect(root.childNodes).toHaveLength(1);
});

it('will touch only the views that change', () => {
  const layout = new StackLayout();
  const root = element(layout);
  const nodes = [0, 1, 2, 3, 4].map(() => element(new Image()));

  root.append(...nodes);

  const insert = vi.spyOn(layout, 'insertChild');
  const remove = vi.spyOn(layout, 'removeChild');

  nodes[0].remove();
  root.appendChild(nodes[1]);

  expect(remove.mock.calls.map(([view]) => view)).toEqual([nodes[0].view, nodes[1].view]);
  expect(insert.mock.calls).toEqual([[nodes[1].view, 3]]);
  expect(children(layout)).toEqual([2, 3, 4, 1].map((index) => nodes[index].view));
});

it('will keep a text node\'s label when it moves', () => {
  const layout = new StackLayout();
  const root = element(layout);
  const first = text('first');
  const second = text('second');

  root.append(first, second);

  const label = children(layout)[0];

  root.appendChild(first);
  expect(children(layout)[1]).toBe(label);
});

it('will keep one node per view', () => {
  const view = new StackLayout();

  expect(element(view)).toBe(element(view));
});

it('will place rendered views after those a layout already holds', () => {
  const layout = new StackLayout();
  const existing = new Image();

  layout.insertChild(existing, 0);

  const root = element(layout);
  const first = element(new Image());

  root.appendChild(first);
  root.insertBefore(element(new Image()), first);

  expect(children(layout)[0]).toBe(existing);
  expect(children(layout)[2]).toBe(first.view);
});

it('will show a text child of a content view as a label', () => {
  const view = new ContentView();

  element(view).append(marker('start'), text('hello'));

  expect(view.content).toBeInstanceOf(Label);
  expect(view.content).toMatchObject({ text: 'hello' });
});
