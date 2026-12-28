import { Model } from "@expressive/mvc";
import type { PluginOption } from "vite";

/**
 * How a package shows an app's pages: a Model the package extends and `Dev` takes with `add`.
 *
 * For packages built on `@expressive/dev`, not for apps. Unstable: it changes in any release.
 * `expressive()` creates one each time Vite loads a config: start work in a plugin's hooks, not in `new()`.
 * Its `flag`, `opt` and `cmd` fields are options and commands of `expressive dev`, headed in help by its static `help`.
 *
 * @example
 * class Web extends Platform {
 *   name = "@acme/web";
 * }
 *
 * class WebDev extends Dev {
 *   platform = add(Web);
 * }
 */
export abstract class Platform extends Model {
  /**
   * The package apps install, which generated code imports from and errors name.
   *
   * - Its root re-exports this package's `Route`, `Router`, `NotFound`, `Redirect` and `env`.
   * - `/client` exports `start(App, preload?)`, which shows the app, and `Root`, the `Route` around its pages, for a 404 and an error nothing caught.
   * - `/jsx-runtime` and `/jsx-dev-runtime` are its JSX.
   * - `/server`, `/fetch` and `/node` re-export this package's.
   * - `/render`, needed only with `document`, exports `render(node, { signal })`, which resolves the `html`, `css` and `head` of a page rendered at build.
   */
  abstract name: string;

  /**
   * Vite plugins the platform adds - new ones each call, as every build and dev server has its own.
   *
   * One without `apply` runs in the dev server only.
   * A build also applies them where it reads route modules, without `buildEnd` and `closeBundle`.
   */
  plugins?(): PluginOption[];

  /**
   * Returns the whole `index.html` document.
   *
   * `source` is the project's own `index.html`, if any, or a document this returned before. What is missing from it is added: at least the module script `/.expressive/main.tsx`, which starts the app.
   * With `page`, `source` is the built document: put the page in it, for `start` to take over, and add nothing else. Throw if it can't hold one - an empty page comes first, to find out.
   * Without this, no address is a page, and nothing renders at build.
   */
  document?(source?: string, page?: Page): string;

  /**
   * Called when `dist/client` and `dist/server` are written.
   *
   * `prerender` renders each static page into `dist/client`. If it can't, it warns and leaves every page to the browser. Any other error fails the build.
   */
  built?(prerender: () => Promise<void>): Promise<void> | void;
}

/** A page rendered at build: what `/render` resolved, the path it is for, and the route modules it used, which `preload` takes. */
export interface Page {
  html: string;
  css: string;
  head: string;
  path: string;
  files?: string[];
}
