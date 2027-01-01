import * as core from '@nativescript/core';
import type { EventData, View } from '@nativescript/core';
import { jsx } from '@expressive/jsx/jsx-runtime';
import type { RenderNode as Node } from '@expressive/jsx';

import { VIEW } from './native-view';
import type { Style } from './tags';

/** A number, text or boolean as it is. Anything else, such as a color, also as NativeScript parses it. */
type Settable<T> = {
  [K in keyof T as K extends 'style' | 'className' | `_${string}` ? never : T[K] extends Function ? never : K]?: T[K] | (T[K] extends string | number | boolean | undefined ? never : string | number) | null;
};

/**
 * Props of a NativeScript view: its own properties, and `on` with an event's name for a listener.
 *
 * A listener receives NativeScript's event.
 */
export type ViewProps<T extends View> = Settable<T> & {
  children?: Node;
  className?: string;
  key?: string | number | null;
  ref?: ((view: T | null) => unknown) | { current: T | null };
  style?: Style;
  [event: `on${Capitalize<string>}`]: ((data: EventData & { object: T } & Record<string, any>) => unknown) | undefined;
  [rule: `_${string}`]: unknown;
};

/**
 * Makes a component of a NativeScript view class, such as a plugin's or your own.
 *
 * @example
 * const Map = native(MapView);
 */
export function native<T extends View>(Type: new () => T) {
  return (props: ViewProps<T>): Node => jsx('native', { ...props, [VIEW]: Type } as object);
}

export const AbsoluteLayout = /* @__PURE__ */ native(core.AbsoluteLayout);
export const ActivityIndicator = /* @__PURE__ */ native(core.ActivityIndicator);
export const Button = /* @__PURE__ */ native(core.Button);
export const ContentView = /* @__PURE__ */ native(core.ContentView);
export const DatePicker = /* @__PURE__ */ native(core.DatePicker);
export const DockLayout = /* @__PURE__ */ native(core.DockLayout);
export const FlexboxLayout = /* @__PURE__ */ native(core.FlexboxLayout);
export const GridLayout = /* @__PURE__ */ native(core.GridLayout);
export const HtmlView = /* @__PURE__ */ native(core.HtmlView);
export const Image = /* @__PURE__ */ native(core.Image);
export const Label = /* @__PURE__ */ native(core.Label);
export const ListPicker = /* @__PURE__ */ native(core.ListPicker);
export const Placeholder = /* @__PURE__ */ native(core.Placeholder);
export const Progress = /* @__PURE__ */ native(core.Progress);
export const ScrollView = /* @__PURE__ */ native(core.ScrollView);
export const SearchBar = /* @__PURE__ */ native(core.SearchBar);
export const SegmentedBar = /* @__PURE__ */ native(core.SegmentedBar);
export const Slider = /* @__PURE__ */ native(core.Slider);
export const StackLayout = /* @__PURE__ */ native(core.StackLayout);
export const Switch = /* @__PURE__ */ native(core.Switch);
export const TextField = /* @__PURE__ */ native(core.TextField);
export const TextView = /* @__PURE__ */ native(core.TextView);
export const TimePicker = /* @__PURE__ */ native(core.TimePicker);
export const WebView = /* @__PURE__ */ native(core.WebView);
export const WrapLayout = /* @__PURE__ */ native(core.WrapLayout);
