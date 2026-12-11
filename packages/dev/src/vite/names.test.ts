import { describe, expect, it } from "vitest";

import { parenthesised, renamed, routeOf, skipped, unrouted } from "./names";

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
  it("will pass a (name) file in api/, refuse a (name) folder, and say what each old name became", () => {
    expect([renamed("(about).ts", false, true), renamed("about.ts", false, true), renamed("shop", true, true)]).toEqual([undefined, undefined, undefined]);
    expect(renamed("(shop)", true, true)).toBe("a folder in api/ has a plain name - the route is (shop).ts beside it, and shop/ holds its helpers and its gate.");
    expect(renamed("(index).ts", false, true)).toBe("index.ts gates its folder - serve the folder's own path from a route named for it, beside it: (<folder>).ts.");
    expect(renamed("[id].ts", false, true)).toBe('[id] is gone - declare the param in a module named for the folder, beside it as (<folder>).ts: export const Params = { id: "" }. The folder\'s own routes win over it; for routes below the param, declare it on the folder\'s index instead.');
    expect(renamed("[...rest].ts", false, true)).toBe("[...rest] is gone - declare a rest param on a route named for the folder, beside it as (<folder>).ts: export const Params = { rest: [] as string[] }.");
    expect(renamed("[...].ts", false, true)).toMatch(/^\[\.\.\.\] is gone - a route's default answers its path and everything below it/);
    expect(renamed("[id]", true, true)).toBe('[id] is gone - move its routes up a level and declare the param on the index there, which moves that folder\'s routes below it: export const Params = { id: "" }.');
    expect(renamed("[id].ts", false, true, true)).toBe('[id] is gone - api/ has no root param. Move it into a folder: api/(<folder>).ts with export const Params = { id: "" }.');
    expect(renamed("(:x).ts", false, true)).toBe("a name starting with : or * reads as a param - name the route (name).ts and declare a Params export.");
    expect(renamed("(a)(b).ts", false, true)).toBe("a route is named (name) - one plain name in parentheses, no brackets.");
    expect(renamed("*.ts", false, true)).toBe("a name starting with : or * reads as a param - name the route (name).ts and declare a Params export.");
  });

  it("will pass a (name) in app/, and point brackets and params at one", () => {
    expect([renamed("(about).tsx", false, false), renamed("(shop)", true, false), renamed("about.tsx", false, false)]).toEqual([undefined, undefined, undefined]);
    expect(renamed("(index).tsx", false, false)).toBe("it is the folder's own module - rename it index.tsx");
    expect(renamed("[id].tsx", false, false)).toBe('[id] is gone - declare the param in a module named for the folder, beside it as (<folder>).tsx: params = { id: "" }. The folder\'s own routes win over it; for routes below the param, declare it on the folder\'s index instead.');
    expect(renamed("[...rest].tsx", false, false)).toBe("[...rest] is gone - declare a rest param on the folder's index, the root's too: params = { rest: [] as string[] }. It holds the path below the folder.");
    expect(renamed("[...].tsx", false, false)).toMatch(/^\[\.\.\.\] is gone - declare a rest param on the folder's index, the root's too: params = \{ path: \[\] as string\[\] \}/);
    expect(renamed("[id]", true, false)).toBe('[id] is gone - move its routes up a level and declare the param on the index there, which moves that folder\'s routes below it: params = { id: "" }.');
    expect(renamed("[slug].tsx", false, false, true)).toBe('[slug] is gone - the root has no segment for a named param. Declare a rest param on app/index.tsx and branch on its length in render() - params = { path: [] as string[] } - or move it into a folder: (<folder>).tsx with params = { slug: "" }.');
    expect(renamed("(:x).tsx", false, false)).toBe("a name starting with : or * reads as a param - name the route (name).tsx and declare a params field.");
    expect(renamed("(a)(b).tsx", false, false)).toBe("a route is named (name) - one plain name in parentheses, no brackets.");
    expect(renamed("*", true, false)).toBe("a name starting with : or * reads as a param - name the route (name)/ and declare a params field.");
  });
});
