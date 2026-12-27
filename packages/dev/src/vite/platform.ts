/**
 * What a package that shows an app's pages gives the host, for `expressive()`, `runDev()` and `runBuild()`.
 *
 * For packages built on `@expressive/dev`, not for apps. Unstable: it changes in any release.
 */
export interface Platform {
  /**
   * The package apps install, which generated code imports from and errors name.
   *
   * - Its root re-exports this package's `Route`, `Router`, `NotFound`, `Redirect` and `env`.
   * - `/client` exports `start(App, preload?)`, which shows the app, and `Root`, the `Route` around its pages, for a 404 and an error nothing caught.
   * - `/jsx-runtime` and `/jsx-dev-runtime` are its JSX.
   * - `/server`, `/fetch` and `/node` re-export this package's.
   * - `/render`, needed only with `html`, exports `render(node, { signal })`, which resolves the `html`, `css` and `head` of a page rendered at build.
   */
  name: string;

  /**
   * Returns the whole `index.html` document, not an element in it.
   *
   * `source` is the project's own `index.html`, if any, or a document this returned before. What is missing from it is added: at least the module script `/.expressive/main.tsx`, which starts the app.
   * With `page`, `source` is the built document: put the page in it, for `start` to take over, and add nothing else. Throw if it can't hold one - an empty page comes first, to find out.
   * Without this, no address is a page, and nothing renders at build.
   */
  html?(source?: string, page?: Page): string;
}

/** A page rendered at build: what `/render` resolved, the path it is for, and the route modules it used, which `preload` takes. */
export interface Page {
  html: string;
  css: string;
  head: string;
  path: string;
  files?: string[];
}
