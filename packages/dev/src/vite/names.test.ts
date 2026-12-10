import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { migration, oldNames, parenthesised, renamed, routeOf, skipped, unrouted } from "./names";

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

describe("skipped", () => {
  it("will leave out tests, specs and declarations, but not _ names or folders named like them", () => {
    expect(["a.test.tsx", "a.spec.ts", "a.d.ts", "_db.ts"].map(entry => skipped(entry, false))).toEqual([true, true, true, false]);
    expect(skipped("a.test", true)).toBe(false);
  });
});

describe("routeOf", () => {
  it("will read the segment of a (name), and none from a plain name", () => {
    expect([routeOf("(about).tsx", false), routeOf("(shop)", true), routeOf("(a.b)", true), routeOf("about.tsx", false), routeOf("(a)(b).tsx", false)]).toEqual(["about", "shop", "a.b", undefined, undefined]);
    expect([parenthesised("(a)(b).tsx", false), parenthesised("(x)", true), parenthesised("x.tsx", false)]).toEqual([true, true, false]);
  });
});

describe("renamed", () => {
  it("will say what each old name became, and pass a plain one", () => {
    expect(renamed("(about).tsx", false, true)).toBe("a plain name is a route now - rename it about.tsx");
    expect(renamed("(shop)", true, true)).toBe("a plain name is a route now - rename it shop/");
    expect(renamed("(index).ts", false, true)).toBe("it is the folder's own page - rename it index.ts");
    expect(renamed("[id].ts", false, true)).toBe('[id] is gone - declare the param in a module named for the folder, beside it: export const Params = { id: "" }. The folder\'s own routes win over it; for routes below the param, declare it on the folder\'s index instead.');
    expect(renamed("[...rest].ts", false, true)).toBe("[...rest] is gone - declare a rest param on a module named for the folder: export const Params = { rest: [] as string[] }.");
    expect(renamed("[...].ts", false, true)).toMatch(/^\[\.\.\.\] is gone - a module's default answers its path and everything below it/);
    expect(renamed("[id]", true, true)).toBe('[id] is gone - move its routes up a level and declare the param on the index there, which moves that folder\'s routes below it: export const Params = { id: "" }.');
    expect(renamed("[id].ts", false, true, true)).toBe('[id] is gone - api/ has no root param. Move it into a folder: api/<folder>.ts with export const Params = { id: "" }.');
    expect(renamed("(:x).ts", false, true)).toBe("parens and brackets are gone - give it a plain name.");
    expect(renamed("(a)(b).ts", false, true)).toBe("parens and brackets are gone - give it a plain name.");
    expect(renamed("*.ts", false, true)).toBe("a name starting with : or * reads as a param - declare a Params export instead.");
    expect(renamed("about.ts", false, true)).toBeUndefined();
  });

  it("will pass a (name) in app/, and point brackets and params at one", () => {
    expect([renamed("(about).tsx", false, false), renamed("(shop)", true, false), renamed("about.tsx", false, false)]).toEqual([undefined, undefined, undefined]);
    expect(renamed("(index).tsx", false, false)).toBe("it is the folder's own module - rename it index.tsx");
    expect(renamed("[id].tsx", false, false)).toBe('[id] is gone - declare the param in a module named for the folder, beside it as (<folder>).tsx: export const Params = { id: "" }. The folder\'s own routes win over it; for routes below the param, declare it on the folder\'s index instead.');
    expect(renamed("[...rest].tsx", false, false)).toBe("[...rest] is gone - declare a rest param on the folder's index, the root's too: export const Params = { rest: [] as string[] }. Its Page gets every path no route below takes.");
    expect(renamed("[...].tsx", false, false)).toMatch(/^\[\.\.\.\] is gone - declare a rest param on the folder's index, the root's too: export const Params = \{ path: \[\] as string\[\] \}/);
    expect(renamed("[id]", true, false)).toBe('[id] is gone - move its routes up a level and declare the param on the index there, which moves that folder\'s routes below it: export const Params = { id: "" }.');
    expect(renamed("[slug].tsx", false, false, true)).toBe('[slug] is gone - the root has no segment for a named param. Declare a rest param on app/index.tsx and branch on its length in Page - export const Params = { path: [] as string[] } - or move it into a folder: (<folder>).tsx with export const Params = { slug: "" }.');
    expect(renamed("(:x).tsx", false, false)).toBe("a name starting with : or * reads as a param - name the route (name).tsx and declare a Params export.");
    expect(renamed("(a)(b).tsx", false, false)).toBe("a route is named (name) - one plain name in parentheses, no brackets.");
    expect(renamed("*", true, false)).toBe("a name starting with : or * reads as a param - name the route (name)/ and declare a Params export.");
  });
});

describe("oldNames", () => {
  it("will list old route names in api/, outside _ folders and non-module files, leaving app/ to its routes", () => {
    expect(oldNames(project(["app/index.tsx", "app/blog/(post).tsx", "app/[slug].tsx", "api/(home).ts", "api/photo/[id]/index.ts"]))).toEqual([
      "api/(home).ts: a plain name is a route now - rename it home.ts",
      'api/photo/[id]: [id] is gone - move its routes up a level and declare the param on the index there, which moves that folder\'s routes below it: export const Params = { id: "" }.',
    ]);
    expect(oldNames(project(["app/(post).tsx", "api/_old/(post).ts", "api/(notes).md", "api/(a).test.ts", "lib/(x).ts"]))).toEqual([]);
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
