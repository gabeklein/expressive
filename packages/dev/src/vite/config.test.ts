import { afterEach, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { pickup } from "./config";

const dirs: string[] = [];

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "pickup-"));
  dirs.push(root);

  for (const [path, src] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), src);
  }

  return root;
}

const MDX = {
  "node_modules/@expressive/mdx/package.json": JSON.stringify({ name: "@expressive/mdx", type: "module", exports: { "./vite": "./vite.js" } }),
  "node_modules/@expressive/mdx/vite.js": `export default () => ({ name: "mdx" });`,
};

it("will add an installed plugin package", async () => {
  expect(await pickup(project({ "package.json": "{}", ...MDX }))).toEqual([{ name: "mdx" }]);
});

it("will add nothing that is not installed", async () => {
  expect(await pickup(project({ "package.json": "{}" }))).toEqual([]);
});

it("will leave plugins to a project's own Vite config", async () => {
  expect(await pickup(project({ "package.json": "{}", "vite.config.ts": "", ...MDX }))).toEqual([]);
});
