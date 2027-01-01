# Head elements, server rendering, hydration

## Head elements

`<title>`, `<meta>` and `<link>` render into `document.head` from anywhere, leaving a `<!--portal-->` marker in place - write them where their data lives.

### Head rules

Of those saying the same thing, only the innermost component's stay in the document, whichever mounted first; unmounting restores the next one out:

- The same thing: a title, a meta with the same `name` or `property`, or `<link rel="canonical">`. Other links and metas add up.
- `og:image`, `og:video` and `og:audio` each count as one with their details (`og:image:width`), so a page's image replaces the layout's and its details.
- One component's repeats stay together, as several `og:image`. Of its titles, the last.
- Between components not inside one another, the later in the page wins.
- Elements already in the document's head are the outermost.

They stay in place inside `<svg>` (not `<foreignObject>`), inside a shadow root, inside the `<head>` of a whole-document render, or with `itemProp` (microdata). Microdata props (`itemProp`, `itemScope`, `itemType`, `itemID`, `itemRef`) and `<meta charSet>`/`property` are typed with React's names.

```tsx
render() {
  const { title, summary } = this.post;

  return <article><title>{title}</title><meta name="description" content={summary} />…</article>;
}
```

### The document's own elements

`<html>`, `<head>` and `<body>` rendered below a container stand for the document's own:

- Attributes of `<html>` and `<body>` go to the real elements and stay live - `<html lang={this.locale}>`. `className` adds to the classes already there; anything else replaces. Of several `<html>` or `<body>`, the innermost says each attribute it has, `className` whole. Unmounting restores what was there - a value the same as theirs counts as written by the server for them, and goes. Only attributes: a `ref` or listener gets a detached stand-in.
- Children of `<html>` and `<body>` render in place. Children of `<head>` hoist as above; anything else in it, as `<script>` and `<style>`, neither shows nor runs - it is for the server's `shell`.

## Server rendering

`renderToString(node)` from `@expressive/dom/server` renders without a DOM and resolves to `{ html, css, head }`: the container's markup as `render()` leaves it, range comments included, the style rules it emitted, and its head elements - the innermost of each, title first. Place `head` before any static `<title>` in the shell, and drop the shell's own tags for the same things. Head elements inside a `<Portal>` are dropped, as the portal's content is.

```tsx
import { renderToString } from '@expressive/dom/server';

const { html, css } = await renderToString(<App />);
```

Put `css` in a `<style>` in the document head. Calls are independent and can run concurrently.

- Suspended renders and lazy components are awaited and retried in place - fallbacks never draw. Load data through `set(async …)` fields; `async new()` is not awaited.
- `new()` runs; effects and `ready` do not. Owned instances are destroyed once rendered; a placed instance is left as it was.
- A `catch` boundary handles an error, then renders again - each failing component recovers once. A retry that fails no further into the subtree than the last rejects; an error an inner boundary gives up on reaches the outer one.
- `renderToString(node, { shell: true })` treats `<html>`, `<head>` and `<body>` as `render()` in a container does. The result's `shell` has the attributes of `html` and `body`, as strings to follow the tag name, and as `head` what `<head>` held besides head elements - unset if no `<html>` rendered. `shell: 'only'` stops at `<body>`, rendering nothing in it.
- `renderToString(node, { signal })` rejects with the signal's reason once it aborts - use it for a timeout (`AbortSignal.timeout(ms)`).
- `markers: false` leaves out the range comments - the output can't be hydrated.
- `inline: true` writes each element's plain class rules into its `style`, in cascade order before its own inline style - for email. Inlined declarations outrank the states and media queries left in `css`. States, media queries and descendant scopes stay in `css` only, and `var()` references are not resolved.
- Portals leave a `<!--portal-->` marker and event handlers render nothing. `value`, `checked` and `selected` become attributes - a `<select>`'s `value` marks its options; textarea `value` becomes its text.
- Attribute and tag names that would break markup throw, and closing tags inside `<script>` and `<style>` text are escaped.
- A declaration that would end its rule early is dropped; others are not normalized - rule text can differ from the browser's.
- Class names end in a hash of their rule (`Card-1au4xe2`) - stable for a rule. A scope anchor (`Card-group`) keeps its plain name. Each rule is prefixed with a `/*depth,ordinal*/` comment `hydrate()` reads to order later rules.

## Hydration

`hydrate(node, container)` mounts over that markup instead of replacing it: nodes are adopted in place, and the returned unmount works like `render()`'s.

- Text the parser merged is split back; markup that differs is replaced where it differs, and leftover nodes and attributes are removed. Matching attributes are not rewritten and `autoFocus` does not refocus.
- A subtree that suspends keeps its server markup - no fallback, no listeners - and is adopted once it renders. One the server did not render shows its fallback.
- A head element replaces its identical server copy from `head` - a stylesheet link once the new one loads. Without `head` in the page, an identical shell element is replaced instead.
- Keep `css` in its `<style>` in the head, comments intact: the document's first styled render or hydrate adopts it as its sheet - server class names kept, rules it holds not reinserted. One render's `css` per document; others are not adopted. Without it, the client opens its own sheet under plain names.
