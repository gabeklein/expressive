import { Label, LayoutBase, ScrollView, Slider, Utils } from '@nativescript/core';
import type { View } from '@nativescript/core';
import { expect, it } from 'vitest';

import { Flex, Layers } from './layout';

const { AT_MOST, EXACTLY } = Utils.layout;
const exactly = (size: number) => EXACTLY + size;
const most = (size: number) => AT_MOST + size;

type Fake = View & { natural: [number, number]; specs: [number, number][]; insets: object };

function view<T extends View>(Type: new () => T, width: number, height: number, props: object = {}) {
  const { style, ...rest } = props as { style?: object };
  const made = Object.assign(new Type(), { natural: [width, height] }, rest);

  Object.assign(made.style, style);
  return made as T & Fake;
}

const text = (value: string, width: number, style?: object) => view(Label, width, 20, { text: value, style });

function box(Type: new () => LayoutBase, style: object, ...children: View[]) {
  const made = view(Type, 50, 20, { style });

  children.forEach((child, index) => made.insertChild(child, index));
  return made;
}

const column = { flexDirection: 'column' };

it('will give a row all the width its column stretches it to', () => {
  const row = box(Flex, {});
  const layers = box(Layers, {});
  const aside = box(Flex, { alignSelf: 'flex-start' });
  const parent = box(Flex, column, row, layers, aside);

  parent.measure(exactly(300), most(500));
  for (const child of [row, layers, aside]) child.measure(most(280), most(500));

  expect(row.specs).toEqual([[exactly(280), most(500)]]);
  expect(layers.specs).toEqual([[exactly(280), most(500)]]);
  expect(aside.specs).toEqual([[most(280), most(500)]]);
});

it('will leave a row its own width in a column that has none, or that aligns it', () => {
  for (const [style, width] of [[column, most(300)], [{ ...column, alignItems: 'center' }, exactly(300)], [{}, exactly(300)]] as const) {
    const row = box(Flex, {});

    box(Flex, style, row).measure(width, most(500));
    row.measure(most(280), most(500));
    expect(row.specs).toEqual([[most(280), most(500)]]);
  }
});

it.each([Flex, Layers])('will measure %o again where it is laid out larger', (Type) => {
  const made = box(Type, {});
  const layout = (width: number, height: number) => made.onLayout(10, 10, 10 + width, 10 + height);

  made.measure(exactly(100), exactly(40));
  layout(100, 40);
  layout(80, 30);
  expect(made.specs).toHaveLength(1);

  layout(100, 90);
  expect(made.specs.at(-1)).toEqual([exactly(100), exactly(90)]);

  made.insets = { left: 0, right: 0, top: 10, bottom: 20 };
  layout(150, 120);
  expect(made.specs.at(-1)).toEqual([exactly(150), exactly(90)]);
});

it('will make layers as large as the largest, within what they are offered', () => {
  const layers = box(Layers, {});

  const size = (width: number, height: number) => {
    layers.measure(width, height);
    return [layers.getMeasuredWidth(), layers.getMeasuredHeight()];
  };

  expect(size(most(300), most(300))).toEqual([50, 20]);
  expect(size(most(30), most(10))).toEqual([30, 10]);
  expect(size(most(300), exactly(200))).toEqual([50, 200]);
  expect(size(exactly(300), most(300))).toEqual([300, 20]);
  expect(size(exactly(300), exactly(200))).toEqual([300, 200]);
  expect(size(0, 0)).toEqual([50, 20]);
});

/** Shrinks a row of `children`, each as measured, to `room`. Returns their widths and the line. */
function shrink(room: number, children: View[], gap = 0) {
  const row = box(Flex, {}, ...children) as unknown as Flex;

  for (const child of children) child.measure(0, 0);

  const line = { _mainSize: children.filter((child) => !child.isCollapsed).reduce((sum, child) => sum + child.getMeasuredWidth(), gap), _crossSize: 20, _gapLengthInMainSize: gap, itemCount: children.length };
  const end = row._shrinkFlexItems(line, 'row', room, 0, 0);

  return { widths: children.map((child) => child.getMeasuredWidth()), line, end };
}

it('will take from each child by its width, none past its longest word', () => {
  const name = text('a long name that wraps', 400);
  const { widths, line, end } = shrink(300, [name, text('12.50', 50), view(Slider, 20, 20, { isCollapsed: true })], 10);

  expect(widths).toEqual([240, 50, 20]);
  expect(line).toMatchObject({ _mainSize: 300, _crossSize: 20 });
  expect(end).toBe(3);
  expect((name as Fake).specs.at(-1)).toEqual([exactly(240), 0]);
});

it('will take from a control that grows before anything else', () => {
  expect(shrink(200, [text('Size 3', 50), view(Slider, 300, 20, { style: { flexGrow: 1 } })]).widths).toEqual([50, 150]);
  expect(shrink(200, [text('a long name that wraps', 300), view(Slider, 0, 20, { style: { flexGrow: 1 } })]).widths).toEqual([200, 0]);
});

it('will keep what cannot shrink, and measure a set height as it is', () => {
  const fixed = view(Slider, 100, 20, { style: { flexShrink: 0 } });
  const tall = view(Slider, 100, 20, { effectiveHeight: 40 });

  expect(shrink(150, [fixed, tall]).widths).toEqual([100, 50]);
  expect(tall.specs.at(-1)).toEqual([exactly(50), exactly(40)]);
  expect(shrink(50, [view(Slider, 100, 20, { style: { flexShrink: 0 } })]).widths).toEqual([100]);
});

it('will keep a child its set width, and room for the words within it', () => {
  const avatar = view(Slider, 44, 44, { effectiveWidth: 44 });
  const layers = Object.assign(box(Layers, {}, avatar), { natural: [44, 44] });
  const row = Object.assign(box(Flex, {}, text('abcde', 50, { fontSize: 10 }), text('abcde', 50, { fontSize: 10 })), { natural: [100, 20], effectivePaddingLeft: 5, effectiveColumnGap: 6 });
  const scroll = view(ScrollView, 100, 20);

  row.eachLayoutChild((child) => child.measure(0, 0));

  expect(shrink(10, [layers, row, scroll]).widths).toEqual([44, 73, 0]);
});

it('will count the gaps of a column', () => {
  const parent = box(Flex, column, view(Label, 10, 20), view(Label, 10, 30)) as unknown as Flex;
  const line = () => ({ _mainSize: 66, _crossSize: 0, _gapLengthInMainSize: 0, itemCount: 2 });

  parent.eachLayoutChild((child) => child.measure(0, 0));

  for (const [name, result] of [['_expandFlexItems', 'expanded'], ['_shrinkFlexItems', 'shrunk']] as const) {
    const used = line();

    expect(parent[name](used, 'column', 100, 4, 0)).toBe(result);
    expect(used._gapLengthInMainSize).toBe(12);
  }

  const row = line();

  parent._expandFlexItems(row, 'row', 100, 4, 0);
  expect(row._gapLengthInMainSize).toBe(0);
});

it('will stretch a child to the height of its row, at the width it has', () => {
  const child = view(Label, 200, 20, { effectiveMarginTop: 4, effectiveMarginBottom: 6 });

  child.measure(exactly(120), 0);
  (box(Flex, {}, child) as unknown as Flex)._stretchViewVertically(child, 60);
  expect(child.specs.at(-1)).toEqual([exactly(120), exactly(50)]);
});
