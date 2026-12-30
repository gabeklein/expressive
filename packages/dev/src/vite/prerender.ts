import { posix } from "node:path";

import type { Page } from "../platform";
import type { Renderer } from "./render";

const PATH = /^\/[^?#]*$/;

/** Each static page, rendered as it is read. A path that can't be warns and is left out. */
export async function* prerender({ paths, render }: Pick<Renderer, "paths" | "render">): AsyncGenerator<Page, void> {
  for (const entry of new Set<unknown>(await paths())) {
    const path = canonical(entry);

    if (!path) {
      console.warn(`${String(entry)} is not an absolute path - not prerendered.`);
      continue;
    }

    let page: Awaited<ReturnType<typeof render>>;

    try {
      page = await render(path);
    } catch (error) {
      console.warn(`${path} was not prerendered: ${(error as Error).message}`);
      continue;
    }

    if (page == "unmatched") console.warn(`${path} matches no route - not prerendered.`);
    else if (!page) yield { path, files: [], left: "server" };
    else if (page == "decided" || page.path !== path) yield { path, files: [], left: "redirect" };
    else yield page;
  }
}

function canonical(path: unknown): string | undefined {
  if (typeof path != "string") return;

  try {
    const decoded = decodeURI(path).replace(/(.)\/$/, "$1");

    if (PATH.test(decoded) && posix.normalize(decoded) === decoded) return encodeURI(decoded);
  } catch {}
}
