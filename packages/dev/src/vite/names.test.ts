import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { changed, legacy, renamed, unrouted } from "./names";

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
    expect(renamed("[id].ts", false, true)).toBe('[id] is gone - declare the param on the route above, in a module named for the folder or the folder\'s index: export const Params = { id: "" }.');
    expect(renamed("[...].ts", false, true)).toMatch(/^\[\.\.\.\] is gone - a module's default answers its path and everything below it/);
    expect(renamed("[...].tsx", false, false)).toMatch(/^\[\.\.\.\] is gone - declare a rest param on a page/);
    expect(renamed("(:x).ts", false, true)).toBe("parens and brackets are gone - give it a plain name.");
    expect(renamed("*.ts", false, true)).toBe("a name starting with : or * reads as a param - declare a Params export instead.");
    expect(renamed("about.tsx", false, false)).toBeUndefined();
  });
});

describe("legacy", () => {
  it("will find an old name anywhere in app/ or api/, outside _ folders", () => {
    expect(legacy(project(["app/index.tsx", "app/blog/(post).tsx"]))).toBe(true);
    expect(legacy(project(["api/photo/[id]/index.ts"]))).toBe(true);
    expect(legacy(project(["app/index.tsx", "app/_old/(post).tsx", "api/(a).test.ts", "lib/(x).ts"]))).toBe(false);
  });
});

describe("changed", () => {
  it("will offer both outcomes for a file plain names would route", () => {
    expect(changed("api/store.ts", "/api/store")).toBe("api/store.ts: a plain name is a route now, so it would serve /api/store - rename it api/_store.ts to keep it private, or keep the name to confirm the route once no (name) or [name] files remain.");
  });
});
