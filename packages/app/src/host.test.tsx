import { Component, Model, pending, set } from '@expressive/mvc';
import { Button, GridLayout, Label, StackLayout, TextField, unsetValue } from '@nativescript/core';
import { afterEach, expect, it, vi } from 'vitest';

import { children, flushMicrotasks, mockPromise, mockWarn } from '../test.setup';
import { Portal, style } from '.';
import { render } from './client';

const warn = mockWarn();

function mount(node: Component.Node) {
  const root = new GridLayout();
  const done = render(node, root);

  return { root, done };
}

function create<T extends Component>(Type: new (...args: any[]) => T) {
  let instance!: T;
  const Any = Type as any;
  const mounted = mount(<Any is={(value: T) => (instance = value)} />);

  return { instance, ...mounted };
}

afterEach(() => {
  (globalThis as any).__DEV__ = true;
});

it('will create views for tags', () => {
  const { root } = mount(<stackLayout><label text="hi" /></stackLayout>);
  const [layout] = children(root);

  expect(layout).toBeInstanceOf(StackLayout);
  expect(children(layout)[0]).toMatchObject({ text: 'hi' });
});

it('will throw for an unknown tag', () => {
  const Div = 'div' as any;

  expect(() => mount(<Div />)).toThrow('Unknown native tag <div>.');
});

it('will update and unset properties', async () => {
  class Field extends Component {
    hint: string | null = 'name';
    editable = true;

    render() {
      return <textField hint={this.hint} editable={this.editable} />;
    }
  }

  const { instance: field, root } = create(Field);
  const view = children(root)[0] as TextField;

  expect(view).toMatchObject({ hint: 'name', editable: true });

  field.hint = null;
  field.editable = false;
  await flushMicrotasks();

  expect(view).toMatchObject({ hint: unsetValue, editable: false });
});

it('will attach, swap and remove event listeners through one native listener', async () => {
  const first = vi.fn();
  const second = vi.fn();

  class Tap extends Component {
    handler: (() => void) | undefined = first;

    render() {
      return <button onTap={this.handler}>Go</button>;
    }
  }

  const { instance: tap, root, done } = create(Tap);
  const button = children(root)[0] as Button & { notify(name: string): void; listeners: Map<string, Set<unknown>> };

  const [listener] = button.listeners.get('tap')!;

  button.notify('tap');
  expect(first).toHaveBeenCalledWith(expect.objectContaining({ eventName: 'tap', object: button }));

  tap.handler = second;
  await flushMicrotasks();
  button.notify('tap');
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(1);
  expect([...button.listeners.get('tap')!]).toEqual([listener]);

  tap.handler = undefined;
  await flushMicrotasks();
  button.notify('tap');
  expect(second).toHaveBeenCalledTimes(1);

  tap.handler = second;
  await flushMicrotasks();
  done();
  button.notify('tap');
  expect(second).toHaveBeenCalledTimes(2);
});

it('will skip an empty handler', () => {
  const { root } = mount(<button onTap={null as any} />);

  expect((children(root)[0] as any).listeners.size).toBe(0);
});

it('will set up a view before showing it', async () => {
  class List extends Component {
    more = false;

    render() {
      return <stackLayout>{this.more && <label text="late" onLoaded={() => {}} />}</stackLayout>;
    }
  }

  const { instance: list, root } = create(List);
  const layout = children(root)[0] as StackLayout;
  const inserted: unknown[] = [];
  const insert = layout.insertChild.bind(layout);

  layout.insertChild = (view: any, index) => {
    inserted.push({ text: view.text, loaded: view.listeners.get('loaded')?.size });
    return insert(view, index);
  };

  list.more = true;
  await flushMicrotasks();

  expect(inserted).toEqual([{ text: 'late', loaded: 1 }]);
});

it('will reset parsed grid specs to empty', async () => {
  class Grid extends Component {
    rows: string | undefined = '*, *';

    render() {
      return <gridLayout rows={this.rows} />;
    }
  }

  const { instance: grid, root } = create(Grid);
  const view = children(root)[0] as GridLayout;

  grid.rows = undefined;
  await flushMicrotasks();

  expect(view.rows).toBe('');
});

it('will drop style values native views reject', async () => {
  class Card extends Component {
    color = 'var(--brand)';

    render() {
      return <label style={{ color: this.color }} />;
    }
  }

  const { instance: card, root } = create(Card);
  const label = children(root)[0] as Label;

  expect(label.style.color).toBe(unsetValue);
  expect(warn).toHaveBeenCalledWith('Style "color: var(--brand)" is not a value native views accept - dropped.');

  Object.defineProperty(label.style, 'color', { set(value) { if (value != unsetValue) throw new Error('Invalid color'); } });
  card.color = 'nope';
  await flushMicrotasks();

  expect(warn).toHaveBeenCalledWith('Style "color: nope" is not a value native views accept - dropped.');

  (globalThis as any).__DEV__ = false;
  warn.mockClear();
  card.color = 'still nope';
  await flushMicrotasks();

  expect(warn).not.toHaveBeenCalled();
});

it('will apply style rules and inline styles to views', async () => {
  class Card extends Component {
    big = true;
    text = 'one';

    render() {
      return <label text={this.text} _title={this.big} style={{ fontSize: this.big ? 32 : undefined }} className={this.big ? 'card' : ''} />;
    }
  }

  style(Card, { _title: { color: 'blue', margin: '4' } });

  const { instance: card, root } = create(Card);
  const label = children(root)[0] as Label;

  expect(label.style).toMatchObject({ color: 'blue', margin: '4', fontSize: 32 });
  expect(label.className).toContain('card');

  (label.style as any).color = 'green';
  card.text = 'two';
  await flushMicrotasks();

  expect(label.style.color).toBe('green');

  card.big = false;
  await flushMicrotasks();

  expect(label.style).toMatchObject({ color: unsetValue, margin: unsetValue, fontSize: unsetValue });
  expect(label.className).not.toContain('card');
});

it('will warn once for a conditional rule it drops', () => {
  class Pressed extends Component {
    render() {
      return <stackLayout><button _press /><button _press /></stackLayout>;
    }
  }

  style(Pressed, { _press: { color: 'blue', ':active': { color: 'red' } } });

  mount(<Pressed />);

  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls[0][0]).toMatch(/^Style rule ".+:where\(:active\)" has a condition native views can't apply - dropped\.$/);
});

it('will not warn outside dev', () => {
  (globalThis as any).__DEV__ = false;

  class Quiet extends Component {
    render() {
      return <button _hold />;
    }
  }

  style(Quiet, { _hold: { ':highlighted': { color: 'red' } } });
  mount(<Quiet />);

  expect(warn).not.toHaveBeenCalled();
});

it('will set function and object refs', async () => {
  const fn = vi.fn();
  const object = { current: null as Label | null };

  class Refs extends Component {
    ref: unknown = fn;

    render() {
      return <label ref={this.ref as any} />;
    }
  }

  const { instance: refs, root, done } = create(Refs);
  const label = children(root)[0];

  await flushMicrotasks();
  expect(fn).toHaveBeenCalledWith(label);

  refs.ref = object;
  await flushMicrotasks();

  expect(fn).toHaveBeenLastCalledWith(null);
  expect(object.current).toBe(label);

  refs.ref = 'ignored';
  await flushMicrotasks();
  expect(object.current).toBe(null);

  done();
});

it('will attach only the latest ref once a suspended view shows', async () => {
  const loaded = mockPromise<string>();
  const first = vi.fn();
  const second = vi.fn();

  class Loads extends Component {
    value = set(() => loaded);

    render() {
      return <label text={this.value} />;
    }
  }

  class Nav extends Model {
    page = 'home';
    ref = first;
  }

  function Page() {
    const { page, ref } = Nav.get();

    return page == 'next' ? <stackLayout ref={ref}><Loads /></stackLayout> : <label text="home" />;
  }

  class App extends Component {
    nav = new Nav();
    fallback = <label text="loading" />;

    render() {
      return <Page />;
    }
  }

  const { instance: app } = create(App);
  pending(() => (app.nav.page = 'next'));
  await flushMicrotasks();

  app.nav.ref = second;
  await flushMicrotasks();

  loaded.resolve('ready');
  await vi.waitFor(() => expect(second).toHaveBeenCalledTimes(1));

  expect(first).not.toHaveBeenCalled();
});

it('will render a portal into a view', async () => {
  class Modal extends Component {
    open = true;

    render() {
      return this.open && <Portal into={target}><label text="modal" /></Portal>;
    }
  }

  const target = new StackLayout();
  const { instance, root } = create(Modal);

  expect(children(root)).toEqual([]);
  expect(children(target)[0]).toMatchObject({ text: 'modal' });

  instance.open = false;
  await flushMicrotasks();

  expect(children(target)).toEqual([]);
});

it('will reject a selector as a portal target', () => {
  const Any = Portal as any;

  expect(() => mount(<Any into="#modal"><label /></Any>)).toThrow('Portal targets must be views on a native host.');
});

it('will replace a root rendered into the same view', async () => {
  class Count extends Component {
    value = 0;

    render() {
      return <label text={String(this.value)} />;
    }
  }

  const root = new GridLayout();
  let first!: Count;

  render(<Count is={(value) => { first = value; }} />, root);
  render(<label text="second" />, root);

  first.value = 1;
  await flushMicrotasks();

  expect(children(root)).toHaveLength(1);
  expect(children(root)[0]).toMatchObject({ text: 'second' });
});

it('will render other nodes untouched', () => {
  const { root } = mount(<>{'plain'}{null}</>);

  expect(children(root)[0]).toMatchObject({ text: 'plain' });
});
