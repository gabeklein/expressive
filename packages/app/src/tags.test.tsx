import { Component } from '@expressive/mvc';
import * as core from '@nativescript/core';
import { unsetValue } from '@nativescript/core';
import { expect, it, vi } from 'vitest';

import { children, flushMicrotasks, mockWarn } from '../test.setup';
import { style } from '.';
import { render } from './client';
import { GridLayout, native, Slider } from './nativescript';

const warn = mockWarn();

type Fake = core.View & { notify(name: string): void; text: string; checked: boolean };

/** Renders `show`, returning its view and a way to show something else in its place. */
function mount<P extends object>(show: (props: P) => Component.Node, given: P) {
  const Show = show as (props: any) => Component.Node;
  let app!: App;

  class App extends Component {
    given = given;

    render() {
      return <Show {...this.given} />;
    }
  }

  const root = new core.GridLayout();

  render(<App is={(value: App) => void (app = value)} />, root);

  return {
    view: children(root)[0] as Fake,
    async set(next: P) {
      app.given = next;
      await flushMicrotasks();
    }
  };
}

const all = (view: core.View) => children(view) as Fake[];

it('will make the view for each tag', () => {
  const { view } = mount(() => <view><row /><layers /><scroll /><text /><button /><input /><input multiline /><image /><switch /><spinner /></view>, {});

  expect(all(view).map((child) => Object.getPrototypeOf(child).constructor.name)).toEqual(['Flex', 'Layers', 'ScrollView', 'Label', 'Button', 'TextField', 'TextView', 'Image', 'Switch', 'ActivityIndicator']);
  expect(view.style.flexDirection).toBe('column');
  expect(all(view)[3].style.whiteSpace).toBe('normal');
  expect(all(view)[9]).toMatchObject({ busy: true });
});

it('will drop a prop its tag does not have', () => {
  const Any = 'text' as any;

  mount(() => <Any onClick={() => {}}>hi</Any>, {});
  expect(warn).toHaveBeenCalledExactlyOnceWith('"onClick" is not a prop of this tag - dropped.');

  (globalThis as any).__DEV__ = false;
  warn.mockClear();
  mount(() => <Any onClick={() => {}} style={{ cursor: 'none' }}>hi<text>lost</text></Any>, {});
  (globalThis as any).__DEV__ = true;
  expect(warn).not.toHaveBeenCalled();
});

it('will call a handler without an event, and a long press once', () => {
  const tap = vi.fn();
  const long = vi.fn();
  const { view } = mount(() => <view onTap={tap} onLongPress={long} />, {});
  const press = (state: number) => (view as any).listeners.get('longPress').forEach((listener: Function) => listener({ state }));

  view.notify('tap');
  press(1);
  press(3);
  expect(tap.mock.calls).toEqual([[]]);
  expect(long.mock.calls).toEqual([[]]);
});

it('will name a view for screen readers', async () => {
  const { view, set } = mount(({ label }: { label?: string }) => <image label={label} />, { label: 'A loaf' } as { label?: string });

  expect(view).toMatchObject({ accessible: true, accessibilityLabel: 'A loaf' });
  await set({});
  expect(view).toMatchObject({ accessible: unsetValue, accessibilityLabel: unsetValue });
});

it('will edit a value, telling only what was typed', async () => {
  const change = vi.fn();
  const submit = vi.fn();
  const { view, set } = mount(({ value }: { value?: string | null }) => <input value={value} onChange={change} onSubmit={submit} placeholder="Note" />, { value: 'one' } as { value?: string | null });

  expect(view).toMatchObject({ text: 'one', hint: 'Note' });
  await set({ value: 'two' });
  expect(view.text).toBe('two');
  expect(change).not.toHaveBeenCalled();

  view.text = 'typed';
  view.notify('returnPress');
  expect(change.mock.calls).toEqual([['typed']]);
  expect(submit.mock.calls).toEqual([['typed']]);

  await set({ value: null });
  expect(view.text).toBe('');
});

it('will pick a keyboard for a type', async () => {
  const { view, set } = mount(({ type }: { type?: 'email' | 'number' | 'password' }) => <input type={type} />, { type: 'email' } as { type?: 'email' | 'number' | 'password' });

  expect(view).toMatchObject({ keyboardType: 'email', secure: false, autocorrect: false, autocapitalizationType: 'none' });
  await set({ type: 'number' });
  expect(view).toMatchObject({ keyboardType: 'number', secure: false, autocorrect: unsetValue, autocapitalizationType: unsetValue });
  await set({ type: 'password' });
  expect(view).toMatchObject({ keyboardType: unsetValue, secure: true, autocorrect: false });
});

it('will disable controls', async () => {
  const { view, set } = mount(({ off }: { off: boolean }) => <view><button disabled={off} /><input disabled={off} /><switch disabled={off} /></view>, { off: true });
  const states = () => all(view).map((child) => child.isEnabled);

  expect(states()).toEqual([false, false, false]);
  expect(all(view)[1]).toMatchObject({ editable: false });
  await set({ off: false });
  expect(states()).toEqual([true, true, true]);
});

it('will switch, telling only what was pressed', async () => {
  const change = vi.fn();
  const { view, set } = mount(({ value }: { value?: boolean }) => <switch value={value} onChange={change} />, { value: true } as { value?: boolean });

  expect(view.checked).toBe(true);
  await set({});
  expect(view.checked).toBe(false);

  view.checked = true;
  view.notify('checkedChange');
  expect(change.mock.calls).toEqual([[true]]);
});

it('will fit an image', async () => {
  const { view, set } = mount(({ fit }: { fit?: 'cover' }) => <image src="~/a.png" fit={fit} />, { fit: 'cover' } as { fit?: 'cover' });

  expect(view).toMatchObject({ src: '~/a.png', stretch: 'aspectFill' });
  await set({});
  expect(view).toMatchObject({ stretch: unsetValue });
});

it('will limit the lines of text', () => {
  expect(mount(() => <text lines={2}>hi</text>, {}).view).toMatchObject({ text: 'hi', maxLines: 2 });
});

it('will hold what a scroll renders in a column or row, which takes the style of content', async () => {
  const { view, set } = mount(({ horizontal }: { horizontal: boolean }) => <scroll horizontal={horizontal} style={{ padding: 8, gap: 4, background: 'red' }}><text>a</text>b</scroll>, { horizontal: false });
  const body = (view as unknown as core.ScrollView).content as Fake;

  expect(all(body).map((child) => child.text)).toEqual(['a', 'b']);
  expect(body.style).toMatchObject({ flexDirection: 'column', padding: 8, gap: 4 });
  expect(Object.keys(view.style)).not.toContain('padding');
  expect(view.style.background).toBe('red');

  await set({ horizontal: true });
  expect(view).toMatchObject({ orientation: 'horizontal' });
  expect(body.style.flexDirection).toBe('row');
});

it('will let only what holds text give up space in a row, and a scroll in a column', async () => {
  const shrinks = (view: core.View) => all(view).map((child) => child.flexShrink);

  const { view, set } = mount(({ keep }: { keep: boolean }) => (
    <view>
      <row><text style={{ flexShrink: keep ? 3 : undefined }}>a</text><view /><input /><image /></row>
      <scroll />
      <text>a</text>
      <text style={{ flex: 1 }}>a</text>
    </view>
  ), { keep: true });

  expect(shrinks(all(view)[0])).toEqual([3, 1, 1, 0]);
  expect(shrinks(view)).toEqual([0, 1, 0, 1]);

  await set({ keep: false });
  expect(shrinks(all(view)[0])).toEqual([1, 1, 1, 0]);
});

it('will settle that again where the direction changes', async () => {
  const { view, set } = mount(({ row }: { row: boolean }) => (
    <view style={{ flexDirection: row ? 'row' : 'column' }}>
      <text>a</text>
      <input multiline />
      <scroll horizontal={row}><text>b</text></scroll>
    </view>
  ), { row: false });

  const scroll = all(view)[2] as unknown as core.ScrollView;
  const shrinks = () => [...all(view), ...all(scroll.content)].map((child) => child.flexShrink);

  expect(shrinks()).toEqual([0, 0, 1, 0]);
  await set({ row: true });
  expect(shrinks()).toEqual([1, 1, 1, 1]);
  await set({ row: false });
  expect(shrinks()).toEqual([0, 0, 1, 0]);
});

it('will hear what is typed after a value its view refuses', async () => {
  const change = vi.fn();
  const text = Object.getOwnPropertyDescriptor(core.TextBase.prototype, 'text')!;
  const spy = vi.spyOn(core.TextField.prototype, 'text', 'set').mockImplementationOnce(() => { throw new Error('refused'); });

  expect(() => mount(() => <input value="bad" />, {})).toThrow('refused');
  spy.mockImplementation(function (this: object, value) { text.set!.call(this, value); });

  const { view } = mount(() => <input onChange={change} />, {});

  view.text = 'typed';
  expect(change).toHaveBeenCalledWith('typed');
  spy.mockRestore();
});

it('will spell CSS as native views do', () => {
  const Show = () => (
    <layers>
      <text _badge>a</text>
      <text _name>b</text>
      <text _odd>c</text>
      <text _edge>d</text>
    </layers>
  );

  style(Show, {
    alignItems: 'start',
    _badge: { alignSelf: 'start', justifySelf: 'end', padding: [4, 10], border: '1px solid rgb(0, 0, 0)', fontSize: '20px' },
    _name: { alignSelf: 'center', justifySelf: 'center', textAlign: 'center', border: 'none' },
    _odd: { alignSelf: 'stretch', justifySelf: 'stretch', fontSize: 17, border: 0, cursor: 'none' },
    _edge: { alignSelf: 'flex-end', justifySelf: 'auto', background: 'url(~/a-40px.png)', border: 'solid 2px red' }
  });

  const { view } = mount(Show, {});
  const [badge, name, odd, edge] = all(view).map((child) => child.style);

  expect(view.style.alignItems).toBe('flex-start');
  expect(badge).toMatchObject({ alignSelf: 'flex-start', verticalAlignment: 'top', horizontalAlignment: 'right', padding: '4 10', borderWidth: '1', borderColor: 'rgb(0, 0, 0)', fontSize: '20' });
  expect(name).toMatchObject({ verticalAlignment: 'middle', horizontalAlignment: 'center', textAlignment: 'center', borderWidth: '0' });
  expect(odd).toMatchObject({ verticalAlignment: 'stretch', horizontalAlignment: 'stretch', fontSize: '17' });
  expect(edge).toMatchObject({ alignSelf: 'flex-end', verticalAlignment: 'bottom', background: 'url(~/a-40px.png)', borderWidth: '2', borderColor: 'red' });
  expect(edge.horizontalAlignment).toBeUndefined();
  expect(warn).toHaveBeenCalledExactlyOnceWith('Style "cursor" is not one native views have - dropped.');
});

it('will go back to the style a tag starts with', async () => {
  const { view, set } = mount(({ wrap }: { wrap?: string }) => <text style={{ whiteSpace: wrap }}>a</text>, { wrap: 'nowrap' } as { wrap?: string });

  expect(view.style.whiteSpace).toBe('nowrap');
  await set({});
  expect(view.style.whiteSpace).toBe('normal');
});

it('will warn of a view inside text', () => {
  mount(() => <text>a<text>b</text></text>, {});
  expect(warn).toHaveBeenCalledExactlyOnceWith('Text and buttons hold text alone - a view inside one is not shown.');
});

it('will render views of NativeScript and of your own, beside tags', () => {
  class Map extends core.View {
    zoom = 1;
  }

  const Own = native(Map);
  const tap = vi.fn();
  const { view } = mount(() => <GridLayout columns="*, auto"><Own zoom={12} onTap={tap} /><text>a</text></GridLayout>, {});
  const [own, text] = all(view);

  expect(view).toMatchObject({ columns: '*, auto' });
  expect(own).toBeInstanceOf(Map);
  expect(own).toMatchObject({ zoom: 12 });
  expect(text.text).toBe('a');

  own.notify('tap');
  expect(tap).toHaveBeenCalledWith({ eventName: 'tap', object: own });
});

it('will reject props a view does not have, or of another kind', () => {
  const nodes = () => [
    // @ts-expect-error
    <text onClick={() => {}} />,
    // @ts-expect-error
    <input value={5} />,
    // @ts-expect-error
    <Slider value="abc" />,
    <Slider value={5} color="red" />
  ];

  expect(nodes).toBeTypeOf('function');
});
