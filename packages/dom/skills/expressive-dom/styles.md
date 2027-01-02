# Styles

Details beyond [SKILL.md](SKILL.md#styles), which has the basic shapes.

## The style prop

`style` recursively flattens arrays. Falsy entries are ignored, strings become DOM class tokens - not declaration text - and objects merge left-to-right into inline declarations. The inline result follows the browser cascade and normally overrides class rules. `className` is for an external browser-only class; it is prepended to classes from `style`.

```tsx
<button
  className="external-widget"
  style={[
    'button',
    active && 'active',
    [compact && 'compact', { width }]
  ]}
/>
```

Rules land in the root a tree mounts into, resolved at mount - the document head, or an adopted sheet on a shadow root (`render()` container or `Portal` target). Variable defaults go to the document and inherit into shadow roots. A Content-Security-Policy has to allow `style-src 'unsafe-inline'`, for rules and server-rendered `style` attributes; there is no nonce option.

### Components that take style

`className` is element-only. `style` on a component forwards through component and transparent boundaries to its host root; fragment output applies it to every host root. Reading `style` during render - destructuring, a spread, `this.props.style`, or a declared `style` field on a Component - takes ownership and suppresses forwarding for that render. Forwarded style overrides the root's own, and the outermost caller wins; a component wanting the last word consumes `style` and places it first:

```tsx
function Field({ style }: { style?: JSX.IntrinsicElements['div']['style'] }) {
  return <label><input style={['field', style]} /></label>;
}

<Field style={['invalid', { color: 'red' }]} />;
```

A component reading `style` receives a frozen object, or `undefined` when nothing was passed. Its own keys are the caller's inline declarations, flattened in written order; classes travel hidden with it. Override with a spread (`{ ...style, color: 'blue' }`), drop a key with rest (`const { width, ...rest } = style`), or merge two with `{ ...a, ...b }` - classes survive all three. Combine style values with arrays (`[a, b, 'local']`); spread to edit declarations. Do not branch on its shape, and do not clone it - `structuredClone` and JSON drop the classes.

## Rules and scopes

Register immutable maps with `style(Component, map)`. `false`, `null`, and `undefined` omit an entry; `0` is a value.

Global rules, `@keyframes` and markup set through `dangerouslySetInnerHTML` take a plain stylesheet - `style()` reaches only JSX the component writes.

- A rule applies when `_name` is truthy on an element, or when the element's host tag is `name`. `0` and `''` do not activate - a rule is on or off, while a macro still treats `0` as a value. Each applied rule is one class named after its source, such as `Button_active`.
- A map never reaches inside a child component, placed as an element or an instance. Rules, base declarations, tag matches and descendant scopes apply only to elements the component's own JSX writes - a `_rule` on a child component element styles that child's root, never its internals. JSX resolves in the scope that wrote it: `children` passed to a wrapper keep the author's rules - including rules nested in a `_rule` on the wrapper element - and the wrapper's rules do not reach them; its base declarations still apply where they are its roots. A function passed as `children` is the author's JSX too: elements it creates resolve in the scope that wrote the function, whichever component calls it. Only the class chain inherits - `Derived` sees `Base`'s rules.
- Component names never match; minifiers rename them. A caller styles a child through `_rule` on the component element, which travels by door. A class Component declaring a matching unmanaged `_` field also receives the value (`expressive-mvc/state/state.md#unmanaged-instance-data`). The value is not reactive, and writing it does not restyle - style is resolved in the caller's render. A component styles its own output through `_rule` in its own render; anything driving behavior belongs in a managed prop.
- `$name` is a condition or variable named on the pack ([Conditions](#conditions), [Variables](#variables)); an unknown one throws, as does one written as a value string (`color: '$brand'`) - values use tokens ([Variables](#variables)).
- Under the dev JSX runtime, a `_name` attribute that no rule matches warns once with the nearest rule name. It counts the writing component's rules, the receiving component's own, and a class Component's `_` field; a `_name` a component received and spreads on is checked where it was written. A rule supplied conditionally (`App.use(wide && rules)`) warns while absent - declare it empty (`_cell: {}`) where it is always present.

### Subcomponents

A map styles `render()` output only, not subcomponents (`expressive-mvc/component.md#subcomponents`). `_` plus a capital letter addresses one by key: its body is that subcomponent's own map - base declarations for its roots, rules and tag matches for its output - resolved through the owner's class wherever it renders.

- A `render = Page` field keeps `Page`'s map, merged over the class's as a subclass map would be.
- A `_Title` body belongs to the class whose prototype defines `Title()` - a subclass inheriting `Title` gets the definer's body, one overriding it starts unstyled with only its own. `style(Fancy, { _Title })` throws unless `Fancy` defines `Title()`; to restyle an inherited piece, override it, or put a rule on it from the owner (`<this.Title _title />`, styled `_title`).
- A PascalCase field holding a function is not a subcomponent - it styles itself with `style(fn, …)` and reads its owner with `Card.get()`.
- `_Title` nested in a rule or condition, or as an attribute on any element, throws.
- To share rules, pass one map to both: `style(Card, shared, { _Title: shared })`.

```tsx
style(Card, {
  _active: { color: 'red' },        // render() only
  _Title: {
    fontWeight: 700,                // Title's roots
    _active: { color: 'blue' }      // Title's output; class Card_Title_active
  }
});
```

## Packs and macros

- Macros are methods of a `Style` subclass, a **pack**; `App.use()` returns the `style` resolving them, one per class. Plain `style` from `@expressive/dom` has none.
- Apps extend `Css` (or their own subclass of it); `Style` is the base for a new host's pack. A getter, a `_` or `$` method, or a field other than a `$name` string throws.
- Every method is a macro - TypeScript's `private` included, since it only hides the name from types. Keep utilities in `#private` methods or at module level; methods bind to one instance, so a macro may call `this.#helper()`. Statics are never macros.
- A component's maps resolve against the pack that styled it wherever it renders, so one component takes one pack - a second throws. `style(X)` with no map joins the pack; subclasses and subcomponents inherit their owner's.
- A macro's parameter may be an object - a bare key is never a scope, so `transform: { translateY: -2 }` reaches a `transform(value: Transform)` macro whole, typed by its interface, and a layer replaces it whole.
- A function inside a map is a value, not a definition - rules are static, so call a plain function in place.
- A key resolves at its topmost definition, the subclass first; a macro returning its own name falls to the next definition down (or calls `super`), then through any `default(value, key)` method, then to the host. `default` is not a map key.
- An override must stay assignable to the method it overrides - annotate the base's return as `object` when shapes differ. A macro returning its own name as `true` with no named definition below throws.
- The host joins arrays with spaces, rejects a function, object or `true` (`No macro handles "gutter"`), and never adds units - `Css` does ([The web pack](#the-web-pack)).

### Pack rules

Maps passed to `use()` hold rules for every component that `style` styles - element defaults (`_button`), app roles (`_muted`), condition blocks (`$dark: { _button: … }`):

```ts
export const style = App.use(base, {
  _button: { padding: 8, color: text },
  _muted: { color: muted }
});
```

They apply only to elements written by a component styled through it, below that component's base declarations and rules; a component's own `_button` adds to the pack's. Of a `<button _primary>`, it outranks the pack's `_primary` on what it declares and leaves the rest to it. The pack's `_button` states still hold over it, and `false` drops a declaration of the pack's. A declaration outside a rule throws, except a variable default ([Variables](#variables)). Each `use()` with maps is a separate scope - one class can serve an app shell and an embeddable widget - while `use()` without maps is shared per class. Children an app passes into a library component keep the app's rules. A component rendering host elements calls `style()`, even with no map - the pack is never inferred from context.

## Layers and order

Repeated `style()` calls add layers and return the component unchanged. One call may take several maps - `style(Meta, assetMeta, wide && compact, { whiteSpace: 'normal' })` layers each in order and skips falsy entries. Layers merge rule by rule at every depth - conditions and nested `_` scopes included; spreading (`{ ...assetMeta, _name: … }`) replaces `assetMeta._name` instead. A rule, condition or subcomponent body may be an array, merged the same way, falsy entries skipped - a shared map with nothing to add needs none (`_tabs: tabs`). Prefer it to spreads for overriding a shared map - a spread replaces each nested level, so every level must re-spread its shared counterpart, and a level later added to the shared map is dropped:

```tsx
_bar: [tabs, { [wide]: { _button: { height: 30 } } }]
// not: { ...tabs, [wide]: { ...tabs[wide], _button: { ...tabs[wide]._button, height: 30 } } }
```

Within a scope, base declarations come first, then rules by base class, derived class, and registration order. A rule first named inside a descendant scope (`_list: { _item: … }`) sorts after every rule of the enclosing scope, wherever it is written; a top-level rule meant to override it belongs in the same scope. A component's registrations close at *its* first render - a lazily loaded module may still call `style()` later for a component that has not rendered.

Inline style always beats classes. Among classes, a caller's rule beats the callee's: a `_rule` on a component element travels as a token through `style`, and each component `style` prop crossed - forwarded or handed on explicitly - adds a door. More doors wins, independent of render or emission order. Blocks emitted past the first door carry a `-dN` suffix. Generated classes are not a selector contract - code and tests find elements by `data-*`, `id` or role.

### Conditions

A key starting with `:` (state) or `@` (environment) holds a map that applies while the condition holds - at the top of a map (the component's roots), inside a rule, or nested in another condition. A `$name` field on the pack names one; `$name` keys resolve to it, and a subclass overrides it like a macro:

```tsx
import { Css } from '@expressive/dom';

class App extends Css {
  $mobile = '@media (max-width: 900px)';
  $open = ':is([open])';
}

export const style = App.use();

style(Select, {
  ':hover': { opacity: 1 },
  _control: {
    border: [1, 'solid', 'var(--border)'],
    ':hover, :focus-within': { borderColor: 'var(--accent)' }
  },
  _grid: { gridTemplateColumns: '1fr 1fr' },
  $mobile: { padding: 4, _grid: { gridTemplateColumns: '1fr' } }
});
```

- Each condition is its own block, sorted right after the block it modifies. It adds no specificity, so doors and inline style win over it as over any rule.
- A `,` in a `:` key lists alternatives (`:is(...)` stays whole); an `@` key is never split.
- `':is([data-mode="dark"] *)'` holds while an ancestor or `<html>` matches - the zero-specificity form of `[data-mode="dark"] .thing`.
- A pseudo-element (`'::placeholder'`, `':hover::after'`) styles that part of the element and cannot hold a `_rule`.
- A rule the browser can't parse is skipped, as in a stylesheet, with a console warning unless it is vendor-prefixed (`'::-moz-range-thumb'` in Chrome).
- `_rule` inside an `@` condition applies that rule under it, at the top level or as a descendant scope.
- `_rule` inside a `:` condition styles descendants while the enclosing element holds the state - `_thumb: { ':hover': { _delete: { opacity: 1 } } }` shows `_delete` while its thumb is hovered; at the top of a map, the state is the component root's and the rule also applies to the root (`':hover': { _div }` styles a root `<div>`). The element holding the state gets a `-group` class. Nested states of one element must all hold (`':hover': { ':focus': { _x } }`); states of different elements chain as ancestors. Both combine with `@`.
- Macros expand inside a condition; one producing a class there throws.
- Rules a macro returns apply where it is written, at the top of a map too - later keys, layers and subclasses override them, and a later `false` for the macro drops them. A `_Title` among them throws.
- CSS names are the vocabulary; each host decides what a condition means. Maps meant to move between hosts should use named conditions (`$mobile` above).
- Layers and subclasses merge a condition's body key by key, like a rule.

A condition's `$name` field starts with `@` or `:`. The `style.Condition` type (`` `:${string}` | `@${string}` ``) types a condition held elsewhere.

### Variables

A `$name` field that is not a condition is a CSS variable. Its value is either a default - the variable is named from the key (`$inkLight` → `--ink-light`) - or a `--name` to use as is, with values supplied elsewhere. Declare `$` fields `readonly` so their literals type the keys:

```ts
class App extends Css {
  readonly $ink = '#222';
  readonly $gap = '8px';
  readonly $brand = '--acme-brand';
  readonly $mobile = '@media (max-width: 900px)';
  readonly $dark = ':is([data-mode="dark"], [data-mode="dark"] *)';
}

export const style = App.use(($) => ({
  $dark: { $ink: '#eee' },
  $mobile: { $gap: '4px' },
  _a: { color: $.brand }
}));

style(Card, ($) => ({ border: [1, 'solid', $.ink], padding: $.gap }));
style(Callout, { $ink: 'crimson' });
```

- A default is emitted once at `:where(:root)`. Values are CSS text - `'8px'`, not `8`.
- As a key, a variable declares itself where it is written. In `use()` rules, at the top or under conditions only, it is a default at `:where(:root)`; in a component map or rule, it overrides for that element and its subtree, every consumer below included.
- A map given to `style()` or `use()` may be a function of the pack's tokens, called once at that call - not per render, and without props. Each token is `'var(--ink)'`, keyed without `$` - a plain string, for templates, arrays and macro arguments. A condition has none.
- Tokens exist only inside those maps. A value picked at render time is a plain string - `` style={{ color: `var(--status-${kind})` }} ``.
- `:root` values under a `:` condition apply while `<html>` matches - a state meant for both, like `$dark` above, lists the element itself (`[data-mode="dark"], [data-mode="dark"] *`).
- Names are global CSS. An app may use bare names; a library uses `--prefix-name` fields so apps and plain CSS can set them without collisions.
- A theme may live in a CSS file instead: `--name` fields with no defaults give typed keys and tokens, and the stylesheet supplies values and modes.
- A variable only one component uses needs no field - write `'--today': 'red'` and `'var(--today)'`.

### The web pack

`Css` is the web pack shipped with the renderer - units for numbers, milliseconds for durations and a `size` shorthand. Apps extend it, or use it as is: `export const style = Css.use()`.

```ts
style(Card, {
  padding: [12, 16],
  margin: [0, 'auto', 24],
  border: [1, 'solid', '#ddd'],
  borderRadius: 8,
  fontSize: 14,
  lineHeight: 20,
  width: '100%',
  height: 'calc(100vh - 56px)'
});
```

- A number gets `px` unless its property takes a bare one - a table generated from Chrome, shared by client and server - so `zIndex: 3` and `fontWeight: 700` stay unitless while `paddingTop: 5` and `marginBlockEnd: 2` do not. A custom property (`'--cols': 3`) keeps its number bare.
- `lineHeight` takes both: up to 4 is a ratio (`1.5`), above 4 is px (`20` is `20px`). A ratio above 4 is a string (`'6'`).
- Every entry of a sequence is sized, so `margin: [1, 2]` is `1px 2px`. Write other units as strings (`'0.85rem'`). `flex` and `columns` take one number, not a sequence - write `flex: '1 1 200px'`.
- `transitionDuration`, `transitionDelay`, `animationDuration` and `animationDelay` are macros taking numbers as milliseconds, `0` included - an array joins with commas. `transition` takes an object keyed by property - `{ opacity: 200, transform: { duration: 300, easing: 'ease-out', delay: 50 } }`; a string passes through, and a layer replaces the object whole.
- `rotate` and `offsetRotate` take degrees. A property where px is wrong gets a macro with its own unit, never a bare number.
- Maps accept a number only for a property where one is valid CSS - `color: 5` is a type error. Strings only where a number's role is ambiguous: `animation` (a time or a count), `font` (a weight or a size), `counterReset` (the count would get px).
- `size` sets width and height (an array sets each); for an axis use the logical properties - `marginInline`, `paddingBlock`.

Plain `style` from `@expressive/dom` has no pack and never guesses: a rule needs `padding: '8px'`, and a bare number reaches CSS unchanged - so a map for a pack with no `default` accepts numbers only where a bare one is valid, plus `0`.

### Typing

Maps are typed by the pack: a bare key must be a CSS property or a method of the pack, `_name` opens a rule, `_Name` a subcomponent (top of a `style()` map only), a `:` or `@` key holds a condition's map, and anything else is rejected - `colr` reports *Did you mean 'color'?* rather than throwing at the terminal. A bare key never takes an object, which is what separates `margin: [0, 8]` from `_margin: { ... }`.

A macro's first parameter types its value; an optional one also takes `true` (`row: true` calls it with none), and a macro with none is a flag taking only `true`. The pack's `style` is `style.Apply<App>`, and `style.Map<App>` types a shared map for it. Plain `style.Map` calls no macros - CSS properties, rules and `--variables` work as they are.

```ts
class App extends Css {
  row(gap?: number) { return { display: 'flex', alignItems: 'center', gap }; }
  edge(side: 'Top' | 'Left') { return { [`border${side}`]: [1, 'solid'] }; }
}

export const style = App.use();
export const toolbar: style.Map<App> = { row: 4, edge: 'Top' };
```

Property keys follow lib.dom's `CSSStyleDeclaration`, which omits some vendor properties. Add a pack method returning one under its own name (`WebkitTapHighlightColor(value: string) { return { WebkitTapHighlightColor: value }; }`) - the key falls through to the host as a declaration.
