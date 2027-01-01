import { ActivityIndicator, Button, Image, Label, LayoutBase, ScrollView, Switch, TextField, TextView, unsetValue } from '@nativescript/core';
import type { View } from '@nativescript/core';
import type { RenderNode as Node } from '@expressive/jsx';

import { Flex, Layers } from './layout';

type Style = string | Record<string, unknown> | false | null | undefined | readonly Style[];

interface Common<T extends View> {
  key?: string | number | null;
  /** What a screen reader says for it. */
  label?: string | null;
  onLongPress?: (() => unknown) | false | null;
  onTap?: (() => unknown) | false | null;
  /** Receives the NativeScript view once it is attached. */
  ref?: ((view: T | null) => unknown) | { current: T | null };
  style?: Style;
  [rule: `_${string}`]: unknown;
}

interface Parent<T extends View> extends Common<T> {
  children?: Node;
}

interface ScrollProps extends Parent<ScrollView> {
  horizontal?: boolean;
}

interface TextProps extends Parent<Label> {
  /** The most lines to show. The rest is cut. */
  lines?: number | null;
}

interface ButtonProps extends Parent<Button> {
  disabled?: boolean;
}

interface InputProps extends Common<TextField | TextView> {
  disabled?: boolean;
  /** Takes many lines. Settled when it is created. */
  multiline?: boolean;
  onChange?: ((value: string) => unknown) | false | null;
  /** Called with the text when return is pressed, unless `multiline`. */
  onSubmit?: ((value: string) => unknown) | false | null;
  placeholder?: string | null;
  /** Picks the keyboard, and hides a `password`. */
  type?: 'text' | 'email' | 'number' | 'phone' | 'url' | 'password' | null;
  value?: string | null;
}

interface ImageProps extends Common<Image> {
  /** How it fills its box - `contain` unless set. */
  fit?: 'contain' | 'cover' | 'fill' | 'none' | null;
  src?: string | null;
}

interface SwitchProps extends Common<Switch> {
  disabled?: boolean;
  onChange?: ((value: boolean) => unknown) | false | null;
  value?: boolean;
}

interface Intrinsics {
  /** Stacks its children in a column. */
  view: Parent<LayoutBase>;
  /** Lays its children out in a row. */
  row: Parent<LayoutBase>;
  /** Scrolls its children, a column unless `horizontal`. */
  scroll: ScrollProps;
  /**
   * Puts its children in one space, later ones in front.
   *
   * A child fills it unless `alignSelf` or `justifySelf` places it.
   */
  layers: Parent<LayoutBase>;
  /** Shows text, wrapping unless `lines` stops it. */
  text: TextProps;
  button: ButtonProps;
  /** Edits text. */
  input: InputProps;
  image: ImageProps;
  switch: SwitchProps;
  /** Shows that something is loading. */
  spinner: Common<ActivityIndicator>;
}

type Setter = (view: any, value: any) => void;

interface Spec {
  create(): View;
  /** Style it starts with, and goes back to. */
  style?: Record<string, unknown>;
  props?: Record<string, Setter>;
  /** NativeScript's event for each of ours, and what its handler receives. */
  events?: Record<string, [name: string, read: (view: any) => unknown]>;
}

const FIT: Record<string, string> = { contain: 'aspectFit', cover: 'aspectFill', fill: 'fill', none: 'none' };
const KEYBOARD = ['email', 'number', 'phone', 'url'];
const PLAIN = ['email', 'url', 'password'];

const to = (key: string, initial: unknown = unsetValue): Setter => (view, value) => void (view[key] = value ?? initial);

const disabled: Setter = (view, value) => void (view.isEnabled = !value);

const TAGS: Record<string, Spec> = {
  view: {
    create: () => new Flex(),
    style: { flexDirection: 'column' }
  },
  row: {
    create: () => new Flex()
  },
  scroll: {
    create() {
      const view = new ScrollView();
      const body = new Flex();

      body.flexDirection = 'column';
      view.content = body;
      return view;
    },
    props: {
      horizontal(view: ScrollView, value) {
        view.orientation = value ? 'horizontal' : 'vertical';
        (view.content as Flex).flexDirection = value ? 'row' : 'column';
        refit(view);
      }
    }
  },
  layers: {
    create: () => new Layers()
  },
  text: {
    create: () => new Label(),
    style: { whiteSpace: 'normal' },
    props: { lines: to('maxLines') }
  },
  button: {
    create: () => new Button(),
    props: { disabled }
  },
  input: {
    create: () => new TextField(),
    props: {
      value: to('text', ''),
      placeholder: to('hint'),
      multiline() {},
      disabled(view, value) {
        disabled(view, value);
        view.editable = !value;
      },
      type(view, value) {
        const plain = PLAIN.includes(value);

        view.keyboardType = KEYBOARD.includes(value) ? value : unsetValue;
        view.secure = value == 'password';
        view.autocorrect = plain ? false : unsetValue;
        view.autocapitalizationType = plain ? 'none' : unsetValue;
      }
    },
    events: {
      onChange: ['textChange', (view) => view.text],
      onSubmit: ['returnPress', (view) => view.text]
    }
  },
  image: {
    create: () => new Image(),
    props: {
      src: to('src'),
      fit: (view, value) => void (view.stretch = FIT[value] ?? unsetValue)
    }
  },
  switch: {
    create: () => new Switch(),
    props: { disabled, value: to('checked', false) },
    events: { onChange: ['checkedChange', (view) => view.checked] }
  },
  spinner: {
    create: () => Object.assign(new ActivityIndicator(), { busy: true })
  }
};

/** An `input` of many lines. Its font is the size of the rest, where iOS makes it smaller. */
const AREA: Spec = { ...TAGS.input, create: () => new TextView(), style: { fontSize: 17 } };

/** What every tag listens for, whose handlers receive nothing. */
const EVENTS: Record<string, string> = { onTap: 'tap', onLongPress: 'longPress' };

const specs = new WeakMap<View, Spec>();
const shrinks = new WeakSet<View>();

/** A view for one of our tags. */
function create(tag: string, props: Record<string, unknown> = {}): View {
  const spec = tag == 'input' && props.multiline ? AREA : Object.hasOwn(TAGS, tag) && TAGS[tag];

  if (!spec) throw new Error(`Unknown native tag <${tag}>.`);

  const view = spec.create();

  specs.set(view, spec);
  Object.assign(view.style, spec.style);
  return view;
}

const specOf = (view: View) => specs.get(view);

/** The view that holds what `view` renders. */
const bodyOf = (view: View) => (specs.get(view) === TAGS.scroll ? ((view as ScrollView).content as View) : view);

/**
 * Settles whether one of our views gives up space its parent lacks.
 *
 * In a row, what holds text or views does. Nothing else does, except a `scroll`. `set` says whether its style decides instead.
 */
function fit(view: View, set = shrinks.has(view)) {
  const spec = specs.get(view);

  if (set) shrinks.add(view);
  else shrinks.delete(view);

  if (!spec || set) return;

  const { parent } = view;
  const inRow = parent instanceof Flex && !parent.flexDirection.startsWith('column');

  view.style.flexShrink = spec == TAGS.scroll || (inRow && (view instanceof Label || view instanceof LayoutBase || view instanceof TextField || view instanceof TextView)) ? 1 : 0;
}

/** Settles it again for what `view` holds, whose direction changed. */
function refit(view: View) {
  (bodyOf(view) as LayoutBase).eachLayoutChild((child) => fit(child));
}

export { bodyOf, create, EVENTS, fit, refit, specOf };
export type { Intrinsics, Style };
