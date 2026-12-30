import { Model } from "@expressive/mvc";
import type { PluginOption } from "vite";

/**
 * How a package shows an app's pages: a Model the package extends and registers with `Dev.for`.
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
 * Dev.for(Web);
 */
export abstract class Platform extends Model {
  /**
   * The package apps install, which generated code imports from and errors name.
   *
   * - Its root re-exports this package's `Route`, `Router`, `NotFound`, `Redirect` and `env`.
   * - `/client` exports `start(App, preload?)`, which shows the app, and `Root`, the `Route` around its pages, for a 404 and an error nothing caught.
   * - `/jsx-runtime` and `/jsx-dev-runtime` are its JSX.
   * - `/server`, `/fetch` and `/node` re-export this package's.
   * - `/render`, needed only to read pages or the document, exports `render(node, { signal, document })`, whose result becomes a page's `output`. With `document` true it is to stop where a page's content begins, resolving what surrounds every page.
   */
  abstract name: string;

  /**
   * Vite plugins the platform adds - new ones each call, as every build and dev server has its own.
   *
   * They run in the dev server, every build, and where a build reads route modules, there without `buildEnd` and `closeBundle`. `apply` narrows it.
   * They follow the host, which makes `/.expressive/main.tsx` the client's input if the project has pages. It starts the app; a plugin can put its own input in its place.
   */
  plugins?(): PluginOption[];

  /**
   * Resolves what the dev server sends for a page opened at `url`, a path with any query.
   *
   * It is asked after gates and `handle`, which can change the response.
   * Its status is replaced: 200, or 404 where no route matches. `Vary: Accept` is added.
   * Without this, no address is a page.
   *
   * `document` renders what surrounds every page, as `Built.document` does. It is kept until an edit, which a rejection is too.
   */
  page?(url: string, document: () => Promise<unknown>): Promise<Response>;

  /**
   * Runs `expressive dev` in place of this package's own server, for a platform whose tools bring one. Resolves once it ends.
   *
   * `port` is `--port`, unset where not given. `--no-inspect` and `--no-env` are refused.
   * On SIGINT and SIGTERM it ends what it started, then raises SIGINT again or resolves, to exit as this package's server does. An error exits non-zero.
   */
  dev?(options: { port?: number }): Promise<void>;

  /**
   * Called when `dist/client` and `dist/server` are written, if the project has pages.
   *
   * An error fails the build.
   */
  built?(build: Built): Promise<void> | void;
}

/** A finished build, as `Platform.built` gets it. */
export interface Built {
  /** Absolute path of `dist/client`. */
  dir: string;
  /**
   * Render what surrounds every page - the root route's own output, or a one-page app's component - as `/render` resolves it with `document`.
   *
   * Resolves `undefined` where nothing surrounds them. Rejects with the first error, as when it calls the server.
   */
  document(): Promise<unknown>;
  /**
   * Render each static page, one at a time as it is read.
   *
   * A path that fails, or that no route matches, warns and is left out.
   * Throws if no page can be rendered, as when the bundle doesn't load.
   */
  pages(): AsyncIterable<Page>;
}

/** A static page of a build. */
export interface Page {
  /** The address, encoded as a browser reports it. */
  path: string;
  /** What the platform's `/render` resolved - unset with `left`. */
  output?: unknown;
  /** The route modules its render used, which `preload` takes. */
  files: string[];
  /** Why it has no output: its render called the server, or answered with a redirect or a 404. */
  left?: "server" | "redirect";
}
