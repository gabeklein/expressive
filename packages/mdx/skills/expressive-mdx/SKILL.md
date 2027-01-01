---
name: expressive-mdx
description: MDX pages for an @expressive/web app (@expressive/mdx) - .mdx files as routes, components pages use without importing, and the Prose and Docs layouts with code blocks, callouts, search and theming. Use when adding or styling .mdx pages, or building a docs site, blog or changelog on Expressive.
---

# @expressive/mdx

```bash
npm install @expressive/mdx    # beside @expressive/web, @expressive/mvc and vite
```

With no `vite.config.ts`, `expressive dev` adds the plugin itself. With one, add it:

```ts
// vite.config.ts
import mdx from "@expressive/mdx/vite";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [mdx()] });
```

`tsconfig.json` needs `"types": ["@expressive/mdx/types"]`, for `.mdx` imports and to leave out `@types/mdx`, which fails without React's types. A `types` list also stops other `@types/*` loading by themselves - name those in use, such as `"node"`.

## Pages

```text
app/(docs)/
  index.tsx        the section - an Mdx, Prose or Docs
  index.mdx        /docs
  setup.mdx        /docs/setup
  _note.mdx        a partial, imported by name - never a page
  (guides)/
    index.json     { "label": "Guides", "pages": ["routing", "forms"] }
    routing.mdx    /docs/guides/routing
```

- Names are plain - `(setup).mdx` fails. `[id].mdx` is a param. An `.mdx` in a folder that isn't routed fails generation.
- Order a folder with `pages` on its Route or in `index.json`, else a numeric `order` in frontmatter - dates are not read. `pages` must name every page, or generation fails. `expressive-web/routes.md#ordering-pages` has the rules.
- A folder is routed when it is `(named)`, or when `pages` above names it: `guides/` needs `pages = ["setup", "guides"]`.
- Frontmatter's `title` is the route's `label`, the rest its `meta` - plain JSON. `NavLinks` and `Docs` read both.
- Only `.mdx`, never `.md`.
- A module exports its content as `default`, `frontmatter` and `toc` - `{ depth, id, title }` for each heading from `h2` to `h3`.
- `![Alt](./photo.jpg)` builds the image beside the page - sizes, preview, lazy loading (`expressive-web/document.md#images`). A section's own `img` component gets them as props. `/photo.jpg` is `public/`'s, as is.
- Headings get slug ids. A markdown `h2` and what follows it, up to the next, is a `<section>`.

## Sections

`Mdx` is a `Route` (`expressive-web/SKILL.md`). Its `Frame` wraps the pages, and its members are the components they render through:

```tsx
// app/(notes)/index.tsx
import { Mdx } from "@expressive/mdx";
import { Chart } from "../chart";

export default class Notes extends Mdx {
  h1 = Heading;
  Chart = Chart;

  protected Author({ name }: { name: string }) {
    return <address>{name}</address>;
  }

  Frame({ children }: { children?: any }) {
    const { page } = this;

    return <article><h1>{page.label}</h1>{children}</article>;
  }
}

function Heading(props: any) {
  return <h1 {...props} />;
}
```

- A lowercase field replaces a markdown element. A PascalCase field or method is a component pages write as `<Chart />` with no import. A page can still import its own.
- A nested section extends `Mdx` and states what differs - the rest comes from the nearest `Mdx` above that has it. A nested `Prose` or `Docs` repeats the frame.
- `page` is the page shown, `{ label, meta }`, known before it loads. `toc` is its headings, filled as it renders - read it in a component placed after the content or in a separate one, or hydration rebuilds the page.
- `Frame` and Route's other hooks are not components a page can name.
- Fields are props: a URL param can't share an element's name (`[code]`).

## Prose

`Mdx` with a look for reading - articles, changelogs, policies. `Article` puts the frontmatter's `title` and `description` above the content, so a page starts at `##`. Pages open at their top or hash, sliding sideways in the order the section lists them, where the browser has view transitions and the reader hasn't asked for less motion. A page outside the section, or a `.tsx` one, just swaps. A page that keeps waiting on data once loaded swaps too. Back and Forward animate where the browser has the Navigation API, to pages left since the section opened. Tune it with global CSS on `::view-transition-old(root)` and `::view-transition-new(root)` - `--mdx-way` is `1` toward a later page, `-1` toward an earlier one - or turn the motion off: `::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none }`.

Pages use these without importing; other code imports them from `@expressive/mdx`:

````mdx
<Tabs labels={["npm", "bun"]}>
```bash
npm install acme
```
```bash
bun add acme
```
</Tabs>

<Cards>
<Card title="Setup" href="/docs/setup" description="From install to first page" />
<Card title="Source" href="https://acme.dev">On our own server</Card>
</Cards>

> [!WARNING]
> GitHub's alerts are callouts: NOTE, TIP, IMPORTANT, WARNING, CAUTION.

<Callout type="tip" title="Shortcut">The same, with a title of its own.</Callout>

<Steps>

### Install

Content under each heading like the first is a step.

### Run

</Steps>

```ts title="app.ts" {2,4-6}
// a title, and lines to mark - after a language
```
````

- `Tabs` takes one block per label. Wrap several in a `<div>`.
- `Card` and markdown links stay in the app for a path inside the section, and leave it otherwise.
- Replace one as any other member: `Callout = Note`.
- `Prose` sets no `<title>`, and lists no pages. A blog does both in its `Frame`, with `NavLinks` (`expressive-url/SKILL.md#navlinks`) - which lists nothing inside a page or `Index`:

```tsx
// app/(blog)/index.tsx - index.mdx beside it is /blog
import { Link, NavLinks } from "@expressive/web";
import { Prose } from "@expressive/mdx";
import { style } from "../style";

export default class Blog extends Prose {
  pages = ["second-post", "first-post"];

  Frame({ children }: { children?: any }) {
    const { Article, page } = this;

    return (
      <main>
        <title>{page.label}</title>
        <Article>{children}</Article>
        <Posts />
      </main>
    );
  }
}

style(Blog, { _Frame: { maxWidth: 720, margin: [0, "auto"], padding: 24 } });

class Posts extends NavLinks {
  Item({ path, label, meta, children }: Parameters<NavLinks["Item"]>[0]) {
    if (path == this.route.path) return null;

    return <li><Link to={path}>{label} <time>{meta?.date}</time></Link>{children}</li>;
  }
}
```

## Docs

`Prose` with a sidebar, the page's contents, search, a theme switch, and previous and next links:

```tsx
// app/(docs)/index.tsx
import { Docs, Search, ThemeToggle } from "@expressive/mdx";

export default class Guide extends Docs {
  site = "Acme";
  edit = "https://github.com/acme/site/edit/main";
  pages = ["setup", "guides"];

  protected Links() {
    return <><Search /><ThemeToggle /><a href="/blog">Blog</a></>;
  }
}
```

| Member | Shows |
| --- | --- |
| `site` | The name in the corner, and after each page's title in the tab |
| `edit` | "Edit this page" links, each page's path from the project root added |
| `Brand()` | The corner - `site` unless replaced |
| `Links()` | Below it - `Search` and `ThemeToggle` unless replaced |
| `Nav()` | The section's pages |
| `Foot()` | The sidebar's end - empty |
| `Contents({ over })` | The page's headings; `over` in a bar naming the section being read, on a screen without room beside |
| `Pager()` | Previous and next |
| `Article({ children })` | The page |
| `Default()` | The page for an unknown path below the section |

Override the piece, not `Frame` - replacing `Frame` drops the edit link and the button hiding the sidebar.

- `Search` opens on ⌘K or Ctrl K and covers the pages of the section it is in. Text a component renders isn't searched. The index holds every routed page's text, even one taken out of `pages` at runtime - don't keep anything private there. In dev, reload to search an edited page.
- `ThemeToggle` sets the root's `color-scheme` and stores `theme` in `localStorage`. Until used, the page keeps its own `color-scheme`, or follows the system. It renders an inline script - allow it in a content security policy.

## Looks

Set variables in the site's CSS. Fonts are the page's:

```css
:root {
  --mdx-accent: light-dark(#6a54e8, #a99cff);
  color-scheme: light dark;
}

body {
  margin: 0;
  font-family: Inter, system-ui, sans-serif;
}
```

`--mdx-ink`, `-soft`, `-paper`, `-accent`, `-raised`, `-fill`, `-line`, `-mono`, `-radius`, `-gap`, `-offset`.

`Theme` is the `Css` pack behind them, to style pieces that match (`expressive-dom/SKILL.md`). The values come with `Prose` and `Docs` - without either, set the variables yourself:

```tsx
// style.ts
import { Theme } from "@expressive/mdx";

export const style = Theme.use();
```

```tsx
import { style } from "./style";

export function Badge({ children }: { children?: any }) {
  return <span>{children}</span>;
}

style(Badge, $ => ({ color: $.accent, edge: true, borderRadius: 99 }));
```

Colors need a browser with `light-dark()` - Chrome 123, Firefox 120, Safari 17.5. `mdx()` builds CSS for those; a `build.target` or `build.cssTarget` of your own lets Vite rewrite it, and the switch stops working.

## Plugin options

`mdx({ … })` takes `@mdx-js/rollup`'s options, and:

- `toc: { depth }` - the deepest heading listed. Default 3.
- `highlight` - Shiki's options, over GitHub's light and dark themes. `false` leaves code plain, without titles or marked lines.
- `remarkPlugins`, `rehypePlugins` - run after its own, before `<section>`s are made.
