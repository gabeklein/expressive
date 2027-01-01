import { vi } from 'vitest';

import type { LayoutBase, View } from '@nativescript/core';

vi.mock('@nativescript/core', () => {
  const unsetValue = Symbol('unset');

  const known = new Proxy({}, { has: (_, key) => key != 'cursor' });
  const [UNSPECIFIED, EXACTLY, AT_MOST] = [0, 1e6, 2e6];

  const layout = {
    UNSPECIFIED,
    EXACTLY,
    AT_MOST,
    makeMeasureSpec: (size: number, mode: number) => mode + size,
    getMeasureSpecMode: (spec: number) => Math.floor(spec / 1e6) * 1e6,
    getMeasureSpecSize: (spec: number) => spec % 1e6,
    toDevicePixels: (value: number) => value
  };

  class View {
    parent: View | null = null;
    className = '';
    style: Record<string, any> = Object.create(known);
    isCollapsed = false;
    effectiveWidth = -2;
    effectiveHeight = -2;
    effectiveMinWidth = 0;
    effectivePaddingLeft = 0;
    effectivePaddingRight = 0;
    effectiveMarginLeft = 0;
    effectiveMarginRight = 0;
    effectiveMarginTop = 0;
    effectiveMarginBottom = 0;
    insets = { left: 0, right: 0, top: 0, bottom: 0 };
    /** What it takes where nothing limits it, and each spec it was measured with. */
    natural: [number, number] = [0, 0];
    specs: [number, number][] = [];
    measured: [number, number] = [0, 0];

    get flexShrink() {
      return this.style.flexShrink ?? 1;
    }

    get flexGrow() {
      return this.style.flexGrow ?? 0;
    }

    get alignSelf() {
      return this.style.alignSelf ?? 'auto';
    }

    getSafeAreaInsets() {
      return this.insets;
    }

    getMeasuredWidth() {
      return this.measured[0];
    }

    getMeasuredHeight() {
      return this.measured[1];
    }

    measure(width: number, height: number) {
      this.specs.push([width, height]);
      this.onMeasure(width, height);
    }

    onMeasure(width: number, height: number) {
      this.measured = [width, height].map((spec, side) => {
        const size = layout.getMeasureSpecSize(spec);
        const mode = layout.getMeasureSpecMode(spec);

        return mode == EXACTLY ? size : mode == AT_MOST ? Math.min(size, this.natural[side]) : this.natural[side];
      }) as [number, number];
    }

    onLayout() {}

    listeners = new Map<string, Set<(data: object) => void>>();

    on(name: string, listener: (data: object) => void) {
      if (!this.listeners.has(name)) this.listeners.set(name, new Set());
      this.listeners.get(name)!.add(listener);
    }

    off(name: string, listener: (data: object) => void) {
      this.listeners.get(name)?.delete(listener);
    }

    notify(name: string) {
      for (const listener of this.listeners.get(name) || []) listener({ eventName: name, object: this });
    }
  }

  class LayoutBase extends View {
    children: View[] = [];

    eachLayoutChild(callback: (child: View) => void) {
      this.children.forEach((child) => callback(child));
    }

    getChildAt(index: number) {
      return this.children[index];
    }

    getChildIndex(child: View) {
      return this.children.indexOf(child);
    }

    getChildrenCount() {
      return this.children.length;
    }

    insertChild(child: View, index: number) {
      if (child.parent) throw new Error('View already has a parent.');
      this.children.splice(index, 0, child);
      child.parent = this;
    }

    removeChild(child: View) {
      if (child.parent !== this) throw new Error("View is not a child.");
      this.children.splice(this.children.indexOf(child), 1);
      child.parent = null;
    }
  }

  class ContentView extends View {
    #content: View | null = null;

    get content() {
      return this.#content;
    }

    set content(view: View | null) {
      if (view?.parent) throw new Error('View already has a parent.');
      if (this.#content) this.#content.parent = null;
      if (view) view.parent = this;
      this.#content = view;
    }
  }

  class TextBase extends View {
    #text = '';

    get text() {
      return this.#text;
    }

    set text(value: string) {
      this.#text = value;
      this.notify('textChange');
    }
  }

  class FlexboxLayout extends LayoutBase {
    get flexDirection() {
      return this.style.flexDirection ?? 'row';
    }

    set flexDirection(value: string) {
      this.style.flexDirection = value;
    }

    effectiveColumnGap = 0;

    get alignItems() {
      return this.style.alignItems ?? 'stretch';
    }

    _getReorderedChildAt(index: number) {
      return this.children[index];
    }

    _expandFlexItems() {
      return 'expanded';
    }

    _shrinkFlexItems() {
      return 'shrunk';
    }
  }

  return {
    unsetValue,
    Utils: { layout },
    View,
    LayoutBase,
    ContentView,
    TextBase,
    Application: { run: vi.fn() },
    AbsoluteLayout: class AbsoluteLayout extends LayoutBase {},
    ActivityIndicator: class ActivityIndicator extends View {},
    Button: class Button extends TextBase {},
    DatePicker: class DatePicker extends View {},
    DockLayout: class DockLayout extends LayoutBase {},
    FlexboxLayout,
    GridLayout: class GridLayout extends LayoutBase {},
    HtmlView: class HtmlView extends View {},
    Image: class Image extends View {},
    Label: class Label extends TextBase {},
    ListPicker: class ListPicker extends View {},
    Placeholder: class Placeholder extends View {},
    Progress: class Progress extends View {},
    ScrollView: class ScrollView extends ContentView {},
    SearchBar: class SearchBar extends View {},
    SegmentedBar: class SegmentedBar extends View {},
    Slider: class Slider extends View {},
    StackLayout: class StackLayout extends LayoutBase {},
    Switch: class Switch extends View {},
    TextField: class TextField extends TextBase {},
    TextView: class TextView extends TextBase {},
    TimePicker: class TimePicker extends View {},
    WebView: class WebView extends View {},
    WrapLayout: class WrapLayout extends LayoutBase {}
  };
});

(globalThis as any).__DEV__ = true;

/** A fake layout's children, in order. */
export function children(view: View) {
  const layout = view as LayoutBase;

  return Array.from({ length: layout.getChildrenCount() }, (_, index) => layout.getChildAt(index));
}

export { flushMicrotasks, mockPromise, mockWarn } from '../mvc/test.setup';
