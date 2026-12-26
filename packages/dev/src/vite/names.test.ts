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
  it("will refuse a route name holding a quote, a colon, a star, a hash, a question mark, a percent or a backslash", () => {
    expect(["(a\"b).tsx", "(a:b).tsx", "(a*b)", "(a#b).tsx", "(a?b)", "(100%).tsx", "(a\\b)"].map((entry, i) => renamed(entry, !entry.includes("."), false))).toEqual(Array(7).fill(`a route name can't hold ", :, *, #, ?, % or \\ - they would break its path; rename it.`));
    expect(renamed("(café-1).tsx", false, false)).toBeUndefined();
  });

  it("will pass a (name) file or a [name] param in api/, refuse a (name) folder and a rest folder", () => {
    expect([renamed("(about).ts", false, true), renamed("about.ts", false, true), renamed("shop", true, true), renamed("[id].ts", false, true), renamed("[id]", true, true), renamed("[...rest].ts", false, true), renamed("[children].ts", false, true)]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
    expect(renamed("(shop)", true, true)).toBe("a folder in api/ has a plain name - the route is (shop).ts beside it, and shop/ holds its helpers and its gate.");
    expect(renamed("(index).ts", false, true)).toBe("index.ts gates its folder - serve the folder's own path from a route named for it, beside it: (<folder>).ts.");
    expect(renamed("[...rest]", true, true)).toBe("a rest param takes the rest of the path, leaving none for a folder - serve it from a route, [...rest].ts.");
    expect(renamed("[a-b].ts", false, true)).toBe("[a-b] names a field of this - use letters, digits, _ or $, not starting with a digit.");
    expect(renamed("(:x).ts", false, true)).toBe("a name starting with : or * reads as a param - name it [name].ts.");
    expect(renamed("(a)(b).ts", false, true)).toBe("a route is named (name) - one plain name in parentheses, no brackets.");
    expect(renamed("*.ts", false, true)).toBe("a name starting with : or * reads as a param - name it [name].ts.");
  });

  it("will pass a (name) or a [name] param in app/, and fail a param it can't name", () => {
    expect([renamed("(about).tsx", false, false), renamed("(shop)", true, false), renamed("about.tsx", false, false)]).toEqual([undefined, undefined, undefined]);
    expect([renamed("[id].tsx", false, false), renamed("[id]", true, false), renamed("[...rest].tsx", false, false), renamed("[slug].tsx", false, false)]).toEqual([undefined, undefined, undefined, undefined]);
    expect(renamed("(index).tsx", false, false)).toBe("it is the folder's own module - rename it index.tsx");
    expect(renamed("(index)", true, false)).toBe("a folder's own page is its index module, so no folder is named (index) - rename it.");
    expect(["[params]", "[constructor]", "[toString]", "[then]", "[valueOf]", "[hasOwnProperty]", "[__proto__]"].map(name => renamed(name, true, false))).toEqual(["params", "constructor", "toString", "then", "valueOf", "hasOwnProperty", "__proto__"].map(name => `[${name}] would set the route's own \`${name}\` prop - rename it.`));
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
