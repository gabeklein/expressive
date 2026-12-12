import { describe, expect, it } from "vitest";

import { apiParams, declared, namesOf, paramKeys, segments, variants, type Key } from "./params";

const keys = (source: string) => declared("app/(x).tsx", "/app/(x).tsx", source)?.keys;

describe("declared", () => {
  it("will read each key's kind and default from the literal", () => {
    expect(keys('export const Params = { id: "", n: 0, "tab": "info", page: 1 satisfies number, off: (-2), path: [] as string[] };')).toEqual([
      { name: "id", kind: "string" },
      { name: "n", kind: "number" },
      { name: "tab", kind: "string", value: "info" },
      { name: "page", kind: "number", value: 1 },
      { name: "off", kind: "number", value: -2 },
      { name: "path", kind: "rest" },
    ]);
  });

  it("will find the statement to rewrite", () => {
    const source = 'import x from "y";\nexport const Params = { id: "" };\nexport const Page = () => x;';
    const found = declared("app/(x).tsx", "/app/(x).tsx", source)!;

    expect(source.slice(found.start, found.end)).toBe('export const Params = { id: "" };');
  });

  it("will skip a module without Params", () => {
    expect(keys("export const Page = () => null;")).toBeUndefined();
    expect(keys("const Params = {}; export const Page = () => Params;")).toBeUndefined();
  });

  it.each([
    ["an imported object", 'import { Params } from "./p"; export { Params };', "Params must be an object literal - the build reads its keys and values from the source - export const Params = { … }."],
    ["a let", 'export let Params = { id: "" };', "declare Params alone - export const Params = { … }."],
    ["a shared declaration", 'export const Params = { id: "" }, other = 1;', "declare Params alone - export const Params = { … }."],
    ["an identifier", 'const base = { id: "" }; export const Params = base;', "Params must be an object literal"],
    ["a spread", 'const base = { id: "" }; export const Params = { ...base };', "Params can't spread"],
    ["a computed key", 'const k = "id"; export const Params = { [k]: "" };', "a computed key or method can't be read at build"],
    ["a method", "export const Params = { id() {} };", "a computed key or method can't be read at build"],
    ["a boolean", "export const Params = { open: false };", "Params.open must be a string, a number or `[] as string[]`"],
    ["a filled array", 'export const Params = { path: ["a"] };', "Params.path must be a string, a number or `[] as string[]`"],
    ["a negated string", 'export const Params = { n: -"1" };', "Params.n must be a string"],
    ["a rest before the end", 'export const Params = { path: [] as string[], id: "" };', "Params.path is a rest param - it takes the rest of the path, so it comes last."],
    ["a required key after a default", 'export const Params = { year: "2024", month: "" };', "Params.month is required after a default"],
  ])("will throw for %s", (_, source, message) => {
    expect(() => keys(source)).toThrow(message);
  });
});

describe("variants", () => {
  const key = (name: string, kind: Key["kind"], value?: string | number): Key => ({ name, kind, ...(value !== undefined && { value }) });

  it("will serve the bare path through the full one", () => {
    expect(variants([key("id", "string")])).toEqual([1]);
    expect(variants([key("id", "string", "new")])).toEqual([0, 1]);
    expect(variants([key("year", "string"), key("month", "string", "01")])).toEqual([1, 2]);
    expect(variants([key("path", "rest")])).toEqual([1]);
    expect(variants([key("a", "string", "x"), key("path", "rest")])).toEqual([0, 2]);
  });

  it("will name segments, rest as a splat, and rename a key an ancestor took", () => {
    const keys = [key("id", "string"), key("path", "rest")];
    const names = namesOf(keys, new Set(["id", "id~1"]));

    expect(names).toEqual(["id~2", "path"]);
    expect(segments(keys, names, 2)).toEqual([":id~2", "*"]);
    expect(segments(keys, names, 1)).toEqual([":id~2"]);
  });
});

describe("apiParams", () => {
  it("will read an api module's Params from the request, converted", () => {
    const code = apiParams([{ name: "id", kind: "string", value: "me" }, { name: "page", kind: "number", value: 1 }, { name: "path", kind: "rest" }], ["id~1", "page"]);
    const Params = new Function("current", code.replace(/^import .*$/m, "const __params = current;").replace("export const", "return"))({ get: () => ({ params: { "id~1": "ada", "*": "a/b" } }) });

    expect({ ...Params }).toEqual({ id: "ada", page: 1, path: ["a", "b"] });

    const bare = new Function("current", code.replace(/^import .*$/m, "const __params = current;").replace("export const", "return"))({ get: () => ({ params: { page: "3" } }) });

    expect({ ...bare }).toEqual({ id: "me", page: 3, path: [] });
  });
});

describe("paramKeys", () => {
  it("will read keys off a sampled params field", () => {
    expect(paramKeys("app/(x).tsx", { id: "", n: 0, tab: "info", page: 2, path: [] })).toEqual([
      { name: "id", kind: "string" },
      { name: "n", kind: "number" },
      { name: "tab", kind: "string", value: "info" },
      { name: "page", kind: "number", value: 2 },
      { name: "path", kind: "rest" },
    ]);
  });

  it("will refuse params that are not a plain object of strings, numbers and one rest", () => {
    const fails = (params: unknown) => () => paramKeys("app/(x).tsx", params);

    expect(fails([])).toThrow('app/(x).tsx: params must be a plain object - params = { id: "" }.');
    expect(fails(new Map())).toThrow("params must be a plain object");
    expect(fails({ id: true })).toThrow('app/(x).tsx: params.id must be a string, a number or `[] as string[]` (the rest of the path).');
    expect(fails({ id: NaN })).toThrow("params.id must be");
    expect(fails({ id: ["a"] })).toThrow("params.id must be");
    expect(fails({ path: [], id: "" })).toThrow("app/(x).tsx: params.path is a rest param - it takes the rest of the path, so it comes last.");
    expect(fails({ tab: "x", id: "" })).toThrow("params.id");
  });
});
