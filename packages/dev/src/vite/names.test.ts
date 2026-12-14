import { describe, expect, it } from "vitest";

import { paramOf, parenthesised, renamed, routeOf, skipped } from "./names";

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
  it("will refuse a route name holding a quote, a colon or a star", () => {
    expect(["(a\"b).tsx", "(a:b).tsx", "(a*b)"].map((entry, i) => renamed(entry, i === 2, false))).toEqual(Array(3).fill(`a route name can't hold ", : or * - they would break its path; rename it.`));
    expect(renamed("(café-1).tsx", false, false)).toBeUndefined();
  });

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

  it("will pass a (name) or a [name] param in app/, and fail a param it can't name", () => {
    expect([renamed("(about).tsx", false, false), renamed("(shop)", true, false), renamed("about.tsx", false, false)]).toEqual([undefined, undefined, undefined]);
    expect([renamed("[id].tsx", false, false), renamed("[id]", true, false), renamed("[...rest].tsx", false, false), renamed("[slug].tsx", false, false, true)]).toEqual([undefined, undefined, undefined, undefined]);
    expect(renamed("(index).tsx", false, false)).toBe("it is the folder's own module - rename it index.tsx");
    expect(renamed("[].tsx", false, false)).toBe("a param needs a name - [id].tsx.");
    expect(renamed("[...]", true, false)).toBe("a rest param needs a name - [...rest]/.");
    expect(renamed("[a-b].tsx", false, false)).toBe("[a-b] names a prop - use letters, digits, _ or $, not starting with a digit.");
    expect(renamed("[children]", true, false)).toBe("[children] would set the route's own `children` prop - rename it.");
    expect(renamed("(:x).tsx", false, false)).toBe("a name starting with : or * reads as a param - name it [name].tsx.");
    expect(renamed("(a)(b).tsx", false, false)).toBe("a route is named (name) - one plain name in parentheses, no brackets.");
    expect(renamed("*", true, false)).toBe("a name starting with : or * reads as a param - name it [name]/.");
  });
});

describe("paramOf", () => {
  it("will read the param a [name] or [...name] entry declares, and none for another", () => {
    expect([paramOf("[id].tsx", false), paramOf("[...rest]", true), paramOf("(id).tsx", false)]).toEqual([{ name: "id", rest: false }, { name: "rest", rest: true }, undefined]);
  });
});
