import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { migration, oldNames, renamed, unrouted } from "./names";

const dirs: string[] = [];

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function project(files: string[]): string {
  const root = mkdtempSync(join(tmpdir(), "names-"));
  dirs.push(root);

  for (const path of files) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), "");
  }

  return root;
}

describe("unrouted", () => {
  it("will leave out _ names, tests, specs and declarations, but not folders named like them", () => {
    expect(["_ui", "_db.ts", "a.test.tsx", "a.spec.ts", "a.d.ts"].map(entry => unrouted(entry, false))).toEqual([true, true, true, true, true]);
    expect([unrouted("about.tsx", false), unrouted("a.test", true), unrouted("_ui", true)]).toEqual([false, false, true]);
  });
});

describe("renamed", () => {
  it("will say what each old name became, and pass a plain one", () => {
    expect(renamed("(about).tsx", false, false)).toBe("a plain name is a route now - rename it about.tsx");
    expect(renamed("(shop)", true, true)).toBe("a plain name is a route now - rename it shop/");
    expect(renamed("(index).tsx", false, false)).toBe("it is the folder's own page - rename it index.tsx");
    expect(renamed("[id].ts", false, true)).toBe('[id] is gone - declare the param in a module named for the folder, beside it: export const Params = { id: "" }. The folder\'s own routes win over it; for routes below the param, declare it on the folder\'s index instead.');
    expect(renamed("[...rest].tsx", false, false)).toBe("[...rest] is gone - declare a rest param on the folder's index, the root's too: export const Params = { rest: [] as string[] }. Its Page gets every path no route below takes.");
    expect(renamed("[...rest].ts", false, true)).toBe("[...rest] is gone - declare a rest param on a module named for the folder: export const Params = { rest: [] as string[] }.");
    expect(renamed("[...].ts", false, true)).toMatch(/^\[\.\.\.\] is gone - a module's default answers its path and everything below it/);
    expect(renamed("[...].tsx", false, false)).toMatch(/^\[\.\.\.\] is gone - declare a rest param on the folder's index, the root's too: export const Params = \{ path: \[\] as string\[\] \}/);
    expect(renamed("[id]", true, false)).toBe('[id] is gone - move its routes up a level and declare the param on the index there, which moves that folder\'s routes below it: export const Params = { id: "" }.');
    expect(renamed("[slug].tsx", false, false, true)).toBe('[slug] is gone - the root has no segment for a named param. Declare a rest param on app/index.tsx and branch on its length in Page - export const Params = { path: [] as string[] } - or move it into a folder: <folder>.tsx with export const Params = { slug: "" }.');
    expect(renamed("[id].ts", false, true, true)).toBe('[id] is gone - api/ has no root param. Move it into a folder: api/<folder>.ts with export const Params = { id: "" }.');
    expect(renamed("(:x).ts", false, true)).toBe("parens and brackets are gone - give it a plain name.");
    expect(renamed("(a)(b).ts", false, true)).toBe("parens and brackets are gone - give it a plain name.");
    expect(renamed("*.ts", false, true)).toBe("a name starting with : or * reads as a param - declare a Params export instead.");
    expect(renamed("about.tsx", false, false)).toBeUndefined();
  });
});

describe("oldNames", () => {
  it("will list old route names in app/ and api/, outside _ folders and non-module files", () => {
    expect(oldNames(project(["app/index.tsx", "app/blog/(post).tsx", "app/[slug].tsx", "api/photo/[id]/index.ts"]))).toEqual([
      'app/[slug].tsx: [slug] is gone - the root has no segment for a named param. Declare a rest param on app/index.tsx and branch on its length in Page - export const Params = { path: [] as string[] } - or move it into a folder: <folder>.tsx with export const Params = { slug: "" }.',
      "app/blog/(post).tsx: a plain name is a route now - rename it post.tsx",
      'api/photo/[id]: [id] is gone - move its routes up a level and declare the param on the index there, which moves that folder\'s routes below it: export const Params = { id: "" }.',
    ]);
    expect(oldNames(project(["app/index.tsx", "app/_old/(post).tsx", "app/(notes).md", "api/(a).test.ts", "lib/(x).ts"]))).toEqual([]);
  });
});

describe("migration", () => {
  it("will name the old names, then the plain files that route once they're gone", () => {
    expect(migration(["app/(a).tsx: rename"], ["api/store.ts → /api/store"])).toBe([
      "Plain file names route now, and these old names remain - rename each:",
      "  app/(a).tsx: rename",
      "Once they're renamed, these plain files route too - prefix _ to keep one private:",
      "  api/store.ts → /api/store",
    ].join("\n"));
    expect(migration(["app/(a).tsx: rename"], [])).toBe("Plain file names route now, and these old names remain - rename each:\n  app/(a).tsx: rename");
  });
});
