# The document, scripts, images and prerendering

## The document

The root route's `Frame` may return the whole document - no `index.html` needed:

```tsx
// app/index.tsx
export default class Site extends Route {
  locale = "en";

  Frame({ children }: { children?: Component.Node }) {
    return (
      <html lang={this.locale}>
        <head>
          <title>Site</title>
          <link rel="icon" href="/icon.svg" />
          <script src="./theme.ts" />
        </head>
        <body className="app">{children}</body>
      </html>
    );
  }
}
```

- An app of one page may return it from that page's function (`app/index.tsx` or `app.tsx`). With more routes, a function index is one page among them - use `Frame`. A build fails for an `<html>` that surrounds only some pages.
- Every page opens in it, prerendered or not. Dev and the build render the `Frame` in Node down to `<body>`, for no page in particular: no page runs, and `this.path` or params say nothing. If it throws, calls the server or takes over 5s, a warning says why and pages open in the default document until scripts load.
- What it makes from the path - a canonical link, JSON-LD - is on each prerendered page and left out of `200.html`. An inline `<script>` or `<style>` and a `<base>` in the head stay as served.
- Charset, viewport, `#root` and the entry script are added.
- In the browser, attributes of `<html>` and `<body>` and the head's `<title>`, `<meta>` and `<link>` stay live, and a page's own replace them (`expressive-dom/server.md#head-elements`).
- `<script src="./theme.ts" />` builds a file - see [Scripts](#scripts).
- `href` is left as written: serve the file from `public/`.
- With an `index.html` too, the `Frame` wins where both say something.

## Scripts

Code that must run before the page shows - a stored theme, analytics - is a file beside the root route, named by a relative `src` in the document's `<head>`: `<script src="./theme.ts" />`.

- Bundled on its own with its imports, to a hashed file in `assets/`. An edit reloads the page in dev.
- Classic: runs before the first paint and blocks it - keep it small. `type="module"` runs after parsing. Once per page load, never on a render.
- Imports scripts and JSON only: `api/` and `_` modules, styles and `import.meta.url` fail the build, as does a missing file.
- A class it adds to `<html>` stays beside the `Frame`'s own `className`; any other attribute both write is the `Frame`'s once it renders.
- A `src` starting with `/` or a URL is left as written. So is any `<script>` outside the document's head - import a page's code instead.

## Images

`<img src="./harbor.jpg" alt="…" />`, or `![…](./harbor.jpg)` in `.mdx`: a literal `src` starting `./` or `../`, relative to the module, builds that file. Prefer it to an import or `public/` for content images.

- With `sharp` installed in the app (`npm install --save-dev sharp`), a build makes WebP copies 480-2700px wide as `srcSet` with `sizes`, and inlines a blurred preview as the element's `background`. Without it, only `width` and `height`.
- Added everywhere: `width`, `height`, `loading="lazy"`, `decoding="async"`. Write `loading="eager"` on a page's first visible image.
- The element's own props win. One literal `width` or `height` derives the other. `srcSet` replaces the generated one and drops `sizes`. `style` merges over the preview. A spread after `src` drops everything but the URL - spread first. On an eager image sized by CSS, write `sizes`.
- Left as written: `/harbor.jpg` (`public/`), URLs, expressions (`src={photo.url}`), `<source>`, modules in `node_modules`, `api/` and `_` modules. To pick between local files at runtime, import them - plain URLs.
- SVG, GIF and animated files keep their file, with a size. See-through and tiny images get no preview.
- CSS setting only `width` keeps the shape; only `height` needs `width: auto`. `object-fit: contain` shows the preview around the image - `style={{ background: "none" }}`.
- Copies lose EXIF, location included; an original published as is keeps it.
- Dev shows the original. A missing file fails, as does one in `api/` or under a `_` name.

## What a build renders

`expressive dev build` (and `runBuild` from `@expressive/web/vite`) builds, then renders each page with `renderToString` (`expressive-dom/server.md#server-rendering`) to `dist/client/<path>/index.html` - markup in `#root`, its `head` ahead of the shell's `<title>` and in place of the shell's tags for the same things (`expressive-dom/server.md#head-elements`), its `css` as a `<style>`. The client hydrates a page prerendered for its path - after loading the route code that page's render used, so a lazy route renders without suspending - and renders anything else fresh. `--no-html` / `{ html: false }` opts out; a failure of the whole step - no empty `<div id="root">` in the shell, a bundle that will not load, a throwing `static paths()` - warns and keeps the client-only build.

- Rendered: every page with no required or rest param above it, plus what `static paths()` lists below one. A listed path no route matches warns and is skipped.
- Server-bound pages stay in the browser - the build never runs server code. During a page's render, calling an `api/` call (`new()` included) aborts that page alone, counted in the summary. A call from an event handler or effect never runs, so its page still renders. A route class that calls the server while built leaves every page below to the browser. A `static paths()` that calls the server lists nothing.
- A page that throws `Redirect` or `NotFound` stays client-rendered and is counted once in the summary. Rendering nothing, another throw or taking over 30s warns per page. A default class awaits `new()` before render; its rejection fails the page. A class built during render may reject later and warn.
- A page's module runs in the build process. A timer it starts at import holds the command open: it exits five seconds after the build settles, with a line on stderr.
- `new()` runs at build and effects do not - DOM listeners and browser-only reads belong in effects. `typeof window` detects the build (`import.meta.env.SSR` is false); a module reading `window` or `document` at load fails the whole step.
- The empty shell is kept as `200.html`; the built service serves `<path>/index.html`, then it. A static host should fall back to `200.html`. One that falls back to the root `index.html` (Cloudflare Pages without a `404.html`) still boots the right page, after showing the home page until scripts load.
