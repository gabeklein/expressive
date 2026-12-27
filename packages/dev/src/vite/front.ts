import type { ViteDevServer } from "vite";

import type { BuildOptions } from "./build";
import type { Kept } from "./modules";
import type { Project } from "./project";

/** What shows an app's pages. The host scans, serves and builds the rest. */
export interface FrontEnd {
  /** Source of the generated routes' `class Root extends Route`, with the screens for no match and for an error nothing caught. `Route`, `NotFound` and JSX are in scope. */
  root: string;
  /** `index.html` for a project without one. */
  shell: string;
  /** Source of the client's entry, which starts the app - its routes module if `routed`, else its component's. */
  entry(app: string, routed?: boolean): string;
  /** Source of the entry that renders pages at build: `paths`, and what each of `sources` lists. */
  prerenderEntry(app: string, paths: string[], sources?: string[], routed?: boolean): string;
  /** A project's own `index.html` with what the entry needs of it. */
  html(source: string): string;
  /** The page for a navigation in dev. */
  page(server: ViteDevServer, url: string, project: Project): Promise<string>;
  /** Runs after the client and server builds. */
  finish(root: string, options: BuildOptions, kept: Kept): Promise<void>;
}
