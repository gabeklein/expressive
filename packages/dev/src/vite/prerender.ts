import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";

import { web } from "../web";
import type { BuildOptions } from "./build";
import type { Kept } from "./modules";
import type { Platform } from "./platform";
import { hasPages, resolveProject } from "./project";
import { launch } from "./render";

export const FALLBACK = "200.html";

const PATH = /^\/[^?#]*$/;

/** Write `dist/client/<path>/index.html` for each static page, keeping the empty shell as `200.html`. */
export async function prerender(root: string, options: BuildOptions = {}, kept?: Kept, platform: Platform = web): Promise<string[]> {
  if (!platform.html || !hasPages(resolveProject(root))) return [];

  const dir = join(root, "dist", "client");
  const shell = readFileSync(join(dir, "index.html"), "utf8");
  const written: string[] = [];
  let served = 0;
  let decided = 0;

  platform.html(shell, { html: "", css: "", head: "", path: "/" });

  writeFileSync(join(dir, FALLBACK), shell);

  const { paths, render, close } = await launch(root, options, kept, platform);

  try {
    const queue = new Set<unknown>(await paths());

    for (const entry of queue) {
      const path = canonical(entry);

      if (!path) {
        console.warn(`${String(entry)} is not an absolute path - not prerendered.`);
        continue;
      }

      try {
        const page = await render(path);

        if (!page) {
          served++;
          continue;
        }

        if (page == "unmatched") {
          console.warn(`${path} matches no route - not prerendered.`);
          continue;
        }

        if (page == "decided" || page.path !== path) {
          decided++;
          continue;
        }

        if (!page.html.replace(/<!--[\s\S]*?-->/g, "").trim()) {
          console.warn(`${path} rendered nothing at build - left to the client.`);
          continue;
        }

        const folder = join(dir, decodeURI(path));

        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, "index.html"), platform.html(shell, page));
        written.push(path);
      } catch (error) {
        console.warn(`${path} was not prerendered: ${(error as Error).message}`);
      }
    }
  } finally {
    close();
  }

  const left = served ? ` - ${served} need${served == 1 ? "s" : ""} the server and render${served == 1 ? "s" : ""} in the browser` : "";
  const decisions = decided ? ` - ${decided} redirect or not-found page${decided == 1 ? "" : "s"} render${decided == 1 ? "s" : ""} in the browser` : "";

  console.log(`Prerendered ${written.length} page${written.length == 1 ? "" : "s"}${left}${decisions}.`);

  return written;
}

function canonical(path: unknown): string | undefined {
  if (typeof path != "string") return;

  try {
    const decoded = decodeURI(path).replace(/(.)\/$/, "$1");

    if (PATH.test(decoded) && posix.normalize(decoded) === decoded) return encodeURI(decoded);
  } catch {}
}
