import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { Built } from "@expressive/dev/command";
import { fill, type Rendered } from "./shell";

const EMPTY = { path: "/", files: [] };

/** Write `<path>/index.html` in `dir` for each of `pages`, keeping the empty shell as `200.html`. Warns if it can't, leaving every page to the browser. */
export async function prerender(dir: string, pages: Built["pages"]): Promise<void> {
  const left = { server: 0, redirect: 0 };
  let written = 0;

  try {
    const shell = readFileSync(join(dir, "index.html"), "utf8");

    fill(shell, EMPTY, { html: "", css: "", head: "" });
    writeFileSync(join(dir, "200.html"), shell);

    for await (const page of pages()) {
      if (page.left) {
        left[page.left]++;
        continue;
      }

      try {
        const output = page.output as Rendered;

        if (!output.html.replace(/<!--[\s\S]*?-->/g, "").trim()) {
          console.warn(`${page.path} rendered nothing at build - left to the client.`);
          continue;
        }

        const folder = join(dir, decodeURI(page.path));

        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, "index.html"), fill(shell, page, output));
        written++;
      } catch (error) {
        console.warn(`${page.path} was not prerendered: ${(error as Error).message}`);
      }
    }
  } catch (error) {
    return console.warn(`Prerendering failed - every page renders in the browser: ${(error as Error).message}`);
  }

  const { server, redirect } = left;
  const calls = server ? ` - ${server} need${server == 1 ? "s" : ""} the server and render${server == 1 ? "s" : ""} in the browser` : "";
  const decisions = redirect ? ` - ${redirect} redirect or not-found page${redirect == 1 ? "" : "s"} render${redirect == 1 ? "s" : ""} in the browser` : "";

  console.log(`Prerendered ${written} page${written == 1 ? "" : "s"}${calls}${decisions}.`);
}
