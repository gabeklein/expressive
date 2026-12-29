import {
  AbsoluteLayout,
  ActivityIndicator,
  Button,
  ContentView,
  DatePicker,
  DockLayout,
  FlexboxLayout,
  GridLayout,
  HtmlView,
  Image,
  Label,
  ListPicker,
  Placeholder,
  Progress,
  ScrollView,
  SearchBar,
  SegmentedBar,
  Slider,
  StackLayout,
  Switch,
  TextField,
  TextView,
  TimePicker,
  View,
  WebView,
  WrapLayout
} from '@nativescript/core';
import type { EventData } from '@nativescript/core';
import type { RenderNode as Node } from '@expressive/jsx';

type Style = string | Record<string, unknown> | false | null | undefined | readonly Style[];

const TAGS = {
  absoluteLayout: AbsoluteLayout,
  activityIndicator: ActivityIndicator,
  button: Button,
  contentView: ContentView,
  datePicker: DatePicker,
  dockLayout: DockLayout,
  flexboxLayout: FlexboxLayout,
  gridLayout: GridLayout,
  htmlView: HtmlView,
  image: Image,
  label: Label,
  listPicker: ListPicker,
  placeholder: Placeholder,
  progress: Progress,
  scrollView: ScrollView,
  searchBar: SearchBar,
  segmentedBar: SegmentedBar,
  slider: Slider,
  stackLayout: StackLayout,
  switch: Switch,
  textField: TextField,
  textView: TextView,
  timePicker: TimePicker,
  webView: WebView,
  wrapLayout: WrapLayout
};

type Tag = keyof typeof TAGS;

function create(tag: string): View {
  const Type = TAGS[tag as Tag];

  if (!Type) throw new Error(`Unknown native tag <${tag}>.`);
  return new Type();
}

type Settable<T> = {
  [K in keyof T as K extends 'style' | 'className' | `_${string}` ? never : T[K] extends Function ? never : K]?: T[K] | string | number | boolean | null;
};

type Attributes<T extends View> = Settable<T> & {
  children?: Node;
  className?: string;
  key?: string | number | null;
  ref?: ((view: T | null) => unknown) | { current: T | null };
  style?: Style;
  [event: `on${Capitalize<string>}`]: ((data: EventData & { object: T } & Record<string, any>) => unknown) | undefined;
  [rule: `_${string}`]: unknown;
};

type Elements = { [K in Tag]: Attributes<InstanceType<(typeof TAGS)[K]>> };

interface Intrinsics extends Elements {}

export { create, TAGS };
export type { Intrinsics, Style, Tag };
