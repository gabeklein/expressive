import { vi } from 'vitest';

import type { LayoutBase, View } from '@nativescript/core';

vi.mock('@nativescript/core', () => {
  const unsetValue = Symbol('unset');

  class View {
    parent: View | null = null;
    className = '';
    style: Record<string, unknown> = {};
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
    text = '';
  }

  return {
    unsetValue,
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
    FlexboxLayout: class FlexboxLayout extends LayoutBase {},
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
