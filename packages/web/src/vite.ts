import { expressive as host, runBuild as build, type BuildOptions as Options } from "@expressive/dev/vite";

import { Web } from "./web";

export type { Host, RouteType } from "@expressive/dev/vite";

export interface BuildOptions extends Options {
  /** Default true; false skips prerendering, leaving every page to the browser. Otherwise each static page renders to `dist/client/<path>/index.html` after the build, keeping the empty shell as `200.html`; skipped when `write` is false, and a failure warns and leaves every page to the browser. */
  html?: boolean;
}

/**
 * The app as Vite plugins, for a hand-written Vite config - the first is the host, with its `api`.
 *
 * Serves the document, the client's entry and route tree under `/.expressive/`, and the `api/` folder beside them, with hot reload.
 * Add `inspect()` from `@expressive/inspect/vite` for the dev relay.
 * The built server's `index.js` copies `.env` files into `process.env` before the app loads.
 * Under `expressive dev` it gives way to the command's own.
 */
export const expressive = () => host(Web);

/** `expressive dev build` - the client into `dist/client`, then the server into `dist/server/index.js` from `server.ts` if present, then any prerendered pages. */
export async function runBuild(root?: string, { html = true, ...options }: BuildOptions = {}): Promise<void> {
  const web = Web.new({ html });

  try {
    await build(root, options, web);
  } finally {
    web.set(null);
  }
}
