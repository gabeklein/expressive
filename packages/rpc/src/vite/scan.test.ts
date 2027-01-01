import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { scanModule, type Sources } from "./scan";

const HTTP = `import { Current, HttpError, NotFound } from "@expressive/rpc";`;
const MVC = `import { Model } from "@expressive/mvc";`;

function scan(source: string, file = "/app/api/todos.ts", others: Record<string, string> = {}) {
  const sources: Sources = {
    resolve: async (spec, importer) => {
      const file = new URL(spec, `file://${importer}`).pathname + ".ts";
      return file in others ? file : undefined;
    },
    read: file => others[file],
  };

  return scanModule(file, source, sources, file => file.startsWith("/app/api/"));
}

describe("calls", () => {
  it("will take each exported async function as a call", async () => {
    const found = await scan(`
      export async function list() {}
      export const add = async (title: string) => title;
      const done = async function () {};
      export { done as complete };
      export type Todo = { id: string };
      export interface Item {}
      type Hidden = 1;
      export type { Hidden };
      export { list as "all" };
      export const b = async () => 1, c = async function () {};
      async function e() {}
      export { e as f };
    `);

    expect(found).toEqual({ calls: ["list", "add", "complete", "all", "b", "c", "f"], signatures: { list: [], add: ["title"], complete: [], all: [], b: [], c: [], f: [] }, errors: [], remotes: [], gate: false, problems: [] });
  });

  it("will read each call's parameter names, a rest one's marked and one destructured object as the body", async () => {
    const { signatures, problems } = await scan(`
      export async function rename(this: void, name: string, tags = [], ...rest: string[]) {}
      export const create = async ({ title, done }: { title: string; done: boolean } = { title: "", done: false }) => title;
      export const get = async (id?: string) => id;
      export const find = async ({ id }: { id: string }) => id;
      export async function scoped(this: void, { id }: { id: string } = { id: "" }) {}
      export async function none() {}
    `);

    expect(signatures).toEqual({ rename: ["name", "tags=", "...rest"], create: "=", get: ["id"], find: null, scoped: "=", none: [] });
    expect(problems).toEqual([]);
  });

  it("will refuse a parameter the body could not key", async () => {
    const { calls, problems } = await scan(`
      export async function mixed(id: string, { title }: { title: string }) {}
      export async function late(id: string, { title }: { title: string } = { title: "" }) {}
      export async function pair([a, b]: [string, string]) {}
      export async function spread(...[a]: string[]) {}
    `);

    expect(calls).toEqual([]);
    expect(problems).toEqual([
      "mixed() destructures a parameter beside others - the body keys each argument by name, so name it, or take one object.",
      "late() destructures a parameter beside others - the body keys each argument by name, so name it, or take one object.",
      "pair() destructures an array or rest parameter - the body keys each argument by name, so name it.",
      "spread() destructures an array or rest parameter - the body keys each argument by name, so name it.",
    ]);
  });

  it("will refuse a sync function, a value, and anything but functions and classes", async () => {
    const { problems } = await scan(`
      export function list() {}
      export const count = 1;
      export const { a } = { a: 1 };
      export enum Kind { A }
    `);

    expect(problems).toEqual([
      "A server module exports async functions and Error subclasses only.",
      "list() is not async - every call to it crosses the wire.",
      "count is neither an async function nor an Error subclass - the client could not use it.",
      "A destructured export is neither an async function nor an Error subclass - the client could not use it.",
    ]);
  });

  it("will refuse an export name the stub could not declare", async () => {
    expect((await scan(`async function list() {} export { list as "list-all" };`)).problems).toEqual([`"list-all" is not an identifier - the client stub could not export it.`]);
  });

  it("will refuse a re-export", async () => {
    const { problems } = await scan(`export { list } from "./other"; export * from "./more";`);

    expect(problems).toEqual(["A server module cannot re-export from another module.", "A server module cannot re-export from another module."]);
  });

  it("will report a syntax error", async () => {
    expect((await scan("export async function (")).problems[0]).toBe("Expected function name");
  });
});

describe("error classes", () => {
  it("will trace an Error through export all", async () => {
    const files = {
      "/packages/dev/index.ts": `export * from "./errors";`,
      "/packages/dev/errors.ts": `export { HttpError } from "@expressive/rpc";`,
    };
    const sources: Sources = {
      resolve: async (spec, importer) => spec === "@expressive/dev" ? "/packages/dev/index.ts" : spec === "@expressive/rpc" ? undefined : new URL(spec, `file://${importer}`).pathname.replace(/\.ts$/, "") + ".ts",
      read: file => files[file as keyof typeof files],
    };
    const found = await scanModule("/app/api/todos.ts", `import { HttpError } from "@expressive/dev"; export class Closed extends HttpError {}`, sources, () => false);
    expect(found.problems).toEqual([]);
    expect(found.errors).toEqual([{ name: "Closed", parent: { id: "http:HttpError" } }]);
  });

  it("will continue past an unrelated export all", async () => {
    const files = {
      "/app/api/base.ts": `export * from "./other"; export * from "./errors";`,
      "/app/api/other.ts": `export class Other extends Error {}`,
      "/app/api/errors.ts": `export { HttpError } from "@expressive/rpc";`,
    };
    const sources: Sources = {
      resolve: async (spec, importer) => spec === "@expressive/rpc" ? undefined : new URL(spec, `file://${importer}`).pathname + ".ts",
      read: file => files[file as keyof typeof files],
    };
    const found = await scanModule("/app/api/todos.ts", `import { HttpError } from "./base"; export class Closed extends HttpError {}`, sources, () => false);
    expect(found.problems).toEqual([]);
    expect(found.errors).toEqual([{ name: "Closed", parent: { id: "http:HttpError" } }]);
  });

  it("will trace a default identifier exporting an imported Error", async () => {
    const files = { "/app/api/base.ts": `import { HttpError } from "@expressive/rpc"; export default HttpError;` };
    const sources: Sources = {
      resolve: async (spec, importer) => spec === "@expressive/rpc" ? undefined : new URL(spec, `file://${importer}`).pathname + ".ts",
      read: file => files[file as keyof typeof files],
    };
    const found = await scanModule("/app/api/todos.ts", `import Base from "./base"; export class Closed extends Base {}`, sources, () => false);
    expect(found.problems).toEqual([]);
    expect(found.errors).toEqual([{ name: "Closed", parent: { id: "http:HttpError" } }]);
  });

  it("will report a default identifier that is not an imported class", async () => {
    const found = await scan(`import Base from "./base"; export class Closed extends Base {}`, "/app/api/todos.ts", {
      "/app/api/base.ts": `const Value = 1; export default Value;`,
    });
    expect(found.errors).toEqual([]);
    expect(found.problems).toEqual(['Closed extends Base, which "./base" does not export as a class.']);
  });

  it("will parse a shared base once in a scan", async () => {
    const read = vi.fn(() => `export class Base extends Error {}`);
    const sources: Sources = { resolve: async () => "/app/api/base.ts", read };
    const found = await scanModule("/app/api/todos.ts", `import { Base } from "./base"; export class First extends Base {} export class Second extends Base {}`, sources, () => true);
    expect(found.problems).toEqual([]);
    expect(found.errors).toEqual([
      { name: "First", parent: { file: "/app/api/base.ts", name: "Base" } },
      { name: "Second", parent: { file: "/app/api/base.ts", name: "Base" } },
    ]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("will follow a re-exported http error to rpc", async () => {
    const files: Record<string, string> = {
      "/packages/dev/server.ts": `import { HttpError as Base } from "@expressive/rpc"; export { Base as HttpError };`,
      "/packages/dev/index.ts": `export { HttpError } from "./server";`,
    };
    const sources: Sources = {
      resolve: async (spec, importer) => spec === "@expressive/dev" ? "/packages/dev/index.ts" : spec === "@expressive/rpc" ? undefined : new URL(spec, `file://${importer}`).pathname.replace(/\.ts$/, "") + ".ts",
      read: file => files[file],
    };
    const found = await scanModule("/app/api/todos.ts", `import { HttpError } from "@expressive/dev"; export class Closed extends HttpError {}`, sources, () => false);

    expect(found.problems).toEqual([]);
    expect(found.errors).toEqual([{ name: "Closed", parent: { id: "http:HttpError" } }]);
  });

  it("will refuse an unrelated class named HttpError", async () => {
    const files: Record<string, string> = {
      "/packages/other/index.ts": `export { HttpError } from "./error";`,
      "/packages/other/error.ts": `export class HttpError {}`,
    };
    const sources: Sources = {
      resolve: async (spec, importer) => spec === "@expressive/other" ? "/packages/other/index.ts" : spec === "@expressive/rpc" ? undefined : new URL(spec, `file://${importer}`).pathname.replace(/\.ts$/, "") + ".ts",
      read: file => files[file],
    };
    const found = await scanModule("/app/api/todos.ts", `import { HttpError } from "@expressive/other"; export class Closed extends HttpError {}`, sources, () => false);

    expect(found.errors).toEqual([]);
    expect(found.problems).toEqual(["Closed is a class but not an Error - only error classes reach the client."]);
  });

  it("will take a subclass of an http error with that error as its parent", async () => {
    const { errors, problems } = await scan(`${HTTP}
      export class Payment extends HttpError { status = 402 }
      export class Missing extends NotFound {}
    `);

    expect(problems).toEqual([]);
    expect(errors).toEqual([
      { name: "Payment", parent: { id: "http:HttpError" } },
      { name: "Missing", parent: { id: "http:NotFound" } },
    ]);
  });

  it("will take the nearest exported class as the parent, past an unexported one", async () => {
    const { errors } = await scan(`${HTTP}
      class Base extends HttpError {}
      export class Billing extends Base {}
      export class Payment extends Billing {}
      export class Refund extends Base {}
    `);

    expect(errors).toEqual([
      { name: "Billing", parent: { id: "http:HttpError" } },
      { name: "Payment", parent: { file: "/app/api/todos.ts", name: "Billing" } },
      { name: "Refund", parent: { id: "http:HttpError" } },
    ]);
  });

  it("will list errors in source order, so each parent is defined first", async () => {
    const { errors } = await scan(`${HTTP}
      class Base extends HttpError {}
      class Payment extends Base {}
      export { Payment, Base as Billing };
    `);

    expect(errors.map(error => error.name)).toEqual(["Billing", "Payment"]);
  });

  it("will take a subclass of a global error without a parent", async () => {
    const { errors, problems } = await scan(`
      export class Over extends Error {}
      export const Wrong = class extends TypeError {};
      class Range extends RangeError {}
      export { Range };
    `);

    expect(problems).toEqual([]);
    expect(errors).toEqual([{ name: "Over" }, { name: "Wrong" }, { name: "Range" }]);
  });

  it("will follow a base imported from another module, taking it as the parent if the folder exports it", async () => {
    const others = {
      "/app/api/errors.ts": `${HTTP} export class Billing extends HttpError {}`,
      "/app/lib/errors.ts": `${HTTP} export class Shared extends NotFound {}`,
    };
    const { errors, problems } = await scan(`
      import { Billing } from "./errors";
      import { Shared } from "../lib/errors";
      export class Payment extends Billing {}
      export class Gone extends Shared {}
    `, undefined, others);

    expect(problems).toEqual([]);
    expect(errors).toEqual([
      { name: "Payment", parent: { file: "/app/api/errors.ts", name: "Billing" } },
      { name: "Gone", parent: { id: "http:NotFound" } },
    ]);
  });

  it("will take a base from a package as an error, verified when the server loads it", async () => {
    const { errors } = await scan(`import type { Issue } from "zod"; import * as z from "zod"; import zod, { ZodError } from "zod"; export class Invalid extends ZodError {}`);

    expect(errors).toEqual([{ name: "Invalid" }]);
  });

  it("will not take a base imported as a type only", async () => {
    const others = { "/app/api/base.ts": `${HTTP} export class Base extends HttpError {} export default class Root extends HttpError {}` };
    const { errors, problems } = await scan(`
      import type { Base } from "./base";
      import { type Base as Other } from "./base";
      import type Root from "./base";
      export class X extends Base {}
      export class Y extends Other {}
      export class Z extends Root {}
      export async function list() {}
    `, undefined, others);

    expect(errors).toEqual([]);
    expect(problems).toEqual([
      "X extends Base, which is neither declared nor imported.",
      "Y extends Other, which is neither declared nor imported.",
      "Z extends Root, which is neither declared nor imported.",
    ]);
  });

  it("will refuse a class that extends itself across modules", { timeout: 1000 }, async () => {
    const others: Record<string, string> = {
      "/app/api/a.ts": `import { B } from "./b"; export class A extends B {}`,
      "/app/api/b.ts": `import { A } from "./a"; export class B extends A {}`,
    };
    const sources: Sources = {
      resolve: spec => new Promise(done => setTimeout(done, 0, `/app/api/${spec.slice(2)}.ts`)),
      read: file => others[file],
    };
    const { errors, problems } = await scanModule("/app/api/todos.ts", `import { A } from "./a"; export class X extends A {} export class Y extends Y {} export const Z = class extends Z {};`, sources, () => true);

    expect(errors).toEqual([]);
    expect(problems).toEqual([
      "A extends B, which extends A - a class cannot extend itself.",
      "Y extends Y - a class cannot extend itself.",
      "Z extends Z - a class cannot extend itself.",
    ]);
  });

  it("will refuse a class that is not an Error", async () => {
    const { problems } = await scan(`${HTTP} ${MVC}
      export class Cart extends Model {}
      export class Plain {}
      export class Store extends Map {}
      export class Request extends Current {}
    `);

    expect(problems).toEqual([
      "Cart is a class but not an Error - only error classes reach the client.",
      ...["Plain", "Store"].map(name => `${name} is a class but not an Error - only error classes reach the client.`),
      "Request is a class but not an Error - only error classes reach the client.",
    ]);
  });

  it("will refuse a base it cannot follow", async () => {
    const others = { "/app/api/values.ts": "export const Value = 1;" };
    const { problems } = await scan(`
      import { Missing } from "./missing";
      import { Value } from "./values";
      const mixin = (B: any) => B;
      export class A extends Missing {}
      export class B extends Value {}
      export class C extends mixin(Error) {}
      export class D extends Undeclared {}
      class E extends F {}
      class F extends E {}
      export { E };
    `, undefined, others);

    expect(problems).toEqual([
      `A extends Missing from "./missing", which does not resolve.`,
      `B extends Value, which "./values" does not export as a class.`,
      "C extends an expression - name its base class.",
      "D extends Undeclared, which is neither declared nor imported.",
      "E extends F, which extends E - a class cannot extend itself.",
    ]);
  });
});

describe("gates", () => {
  it("will take an index's default Model as its folder's gate", async () => {
    expect(await scan(`${MVC} export default class Gate extends Model {} export async function ping() {}`, "/app/api/index.ts"))
      .toEqual({ calls: ["ping"], signatures: { ping: [] }, errors: [], remotes: [], gate: true, problems: [] });
  });

  it("will take a gate extending a root class that is not an http error, as Current", async () => {
    expect(await scan(`import { Current } from "@expressive/rpc"; export default class Gate extends Current {}`, "/app/api/index.ts"))
      .toEqual({ calls: [], signatures: {}, errors: [], remotes: [], gate: true, problems: [] });
  });

  it("will follow a gate's default through a local name and an imported base", async () => {
    const others = { "/app/lib/session.ts": `${MVC} export class Session extends Model {}` };
    const found = await scan(`import { Session } from "../../lib/session"; class Gate extends Session {} export default Gate;`, "/app/api/admin/index.ts", others);

    expect(found.gate).toBe(true);
  });

  it("will refuse a default outside an index", async () => {
    expect((await scan(`${MVC} export default class Gate extends Model {}`)).problems).toEqual(["Only a folder's index may export a default - its gate."]);
  });

  it("will take an index's default function as its gate", async () => {
    expect(await scan(`export default async function () {} export async function ping() {}`, "/app/api/index.ts")).toEqual({ calls: ["ping"], signatures: { ping: [] }, errors: [], remotes: [], gate: true, problems: [] });
    expect((await scan(`const gate = () => {}; export default gate;`, "/app/api/index.ts")).gate).toBe(true);
  });

  it("will refuse an index's default that is neither a function nor a Model", async () => {
    const problem = "An index's default is its folder's gate - a function run before each call, or a Model subclass built for each request.";

    expect((await scan(`export default 1;`, "/app/api/index.ts")).problems).toEqual([problem]);
    expect((await scan(`export default class Oops extends Error {}`, "/app/api/index.ts")).problems).toEqual([problem]);
    expect((await scan(`export default class extends Undeclared {}`, "/app/api/index.ts")).problems).toEqual(["default extends Undeclared, which is neither declared nor imported."]);
  });

  const gateOf = (source: string, only: string[]) =>
    scanModule("/app/api/index.ts", source, { resolve: async () => undefined, read: () => "" }, () => false, new Set(only));

  it.each([
    `import { guard } from "../lib/guard"; export default guard;`,
    `import { guard } from "../lib/guard"; export { guard as default };`,
    `export { guard as default } from "../lib/guard";`,
    `export { default } from "../lib/guard";`,
  ])("will take a default from elsewhere, checked as it loads: %s", async source => {
    expect(await gateOf(source, ["default"])).toMatchObject({ gate: true, problems: [] });
    expect(await gateOf(source, [])).toMatchObject({ gate: false, problems: [] });
  });

  it("will refuse a namespace or a type as an index's default", async () => {
    for (const source of [`export * as default from "../lib/guard";`, `import * as guard from "../lib/guard"; export { guard as default };`])
      expect(await gateOf(source, ["default"])).toMatchObject({ gate: false, problems: [expect.stringContaining("An index's default is its folder's gate")] });

    expect(await gateOf(`export type { default } from "../lib/guard"; export { type guard } from "../lib/guard";`, ["default"])).toMatchObject({ gate: false, problems: [expect.stringContaining("as a type alone")] });
  });
});

describe("only", () => {
  const only = (source: string, names: string[], file?: string, others?: Record<string, string>) => {
    const sources: Sources = { resolve: async spec => (spec.endsWith("base") ? "/app/api/base.ts" : undefined), read: () => `export class Base extends Error {}` };
    return scanModule(file ?? "/app/api/todos.ts", source, sources, file => file.startsWith("/app/api/"), new Set(names));
  };

  it("will take only the names given as calls, leaving the rest unchecked on the server", async () => {
    const found = await only(`${MVC}
      import { helper } from "./helper";
      export async function list() {}
      export async function internal() {}
      export function sync() {}
      export const count = 1;
      export enum Kind { A }
      export { helper };
      export * from "./more";
      export { other } from "./other";
      export class Store extends Model {}
      export default async function () {}
    `, ["list"]);

    expect(found).toEqual({ calls: ["list"], signatures: { list: [] }, errors: [], remotes: [], gate: false, problems: [] });
  });

  it("will still take every Error class, leaf or not, under its parent", async () => {
    const found = await only(`${HTTP}
      import { Base } from "./base";
      export class Over extends HttpError {}
      export class Late extends Base {}
      export class Odd extends Undeclared {}
    `, ["Over"]);

    expect(found).toEqual({ calls: [], signatures: {}, errors: [{ name: "Over", parent: { id: "http:HttpError" } }, { name: "Late", parent: { file: "/app/api/base.ts", name: "Base" } }], remotes: [], gate: false, problems: [] });
  });

  it("will refuse an error class declaring a field an error reply keeps, leaf or not", async () => {
    const source = `${HTTP}
      export class Typed extends HttpError { type = "x"; static detail = 1; }
      export class Detailed extends Error { constructor(public detail: string, readonly level = 1, plain?: string) { super(); } }
      export class Fine extends Error { ["type"] = 1; label() {} }
    `;
    const message = (name: string, fields: string) => `${name} declares ${fields} - an error reply keeps those for its class and message; name the field otherwise.`;

    expect((await scan(source)).problems).toEqual([message("Typed", "`type`"), message("Detailed", "`detail`")]);
    expect((await only(source, [])).problems).toEqual([message("Typed", "`type`"), message("Detailed", "`detail`")]);
  });

  it("will still refuse a leaf the client could not call", async () => {
    const { problems } = await only(`export function sync() {} export const count = 1; export async function fine() {} export async function* rows() {} export function* ids() {}`, ["sync", "count", "rows", "ids"]);

    expect(problems).toEqual([
      "sync() is not async - every call to it crosses the wire.",
      "count is neither an async function nor an Error subclass - the client could not use it.",
      "rows() is a generator - a call answers one value; return an array, or stream it from a route.",
      "ids() is a generator - a call answers one value; return an array, or stream it from a route.",
    ]);
  });

  it("will take an index's default as its gate only when named", async () => {
    expect(await only(`${MVC} export default class Gate extends Model {} export { a } from "./a";`, ["default"], "/app/api/index.ts")).toEqual({ calls: [], signatures: {}, errors: [], remotes: [], gate: true, problems: [] });
    expect(await only(`export default () => {}; export { a } from "./a";`, ["default"], "/app/api/index.ts")).toEqual({ calls: [], signatures: {}, errors: [], remotes: [], gate: true, problems: [] });
    expect((await only(`export default 1;`, ["default"], "/app/api/index.ts")).problems).toEqual(["An index's default is its folder's gate - a function run before each call, or a Model subclass built for each request."]);
    expect(await only(`export default function Page() {}`, [], "/app/api/index.ts")).toEqual({ calls: [], signatures: {}, errors: [], remotes: [], gate: false, problems: [] });
  });
});

describe("remote classes", () => {
  const dirs: string[] = [];
  const REMOTE = { ".": "./server.js", "./rpc-runtime": "./remote.js" };
  const pkg = (name: string, exports?: unknown) => JSON.stringify({ name, exports });

  afterEach(() => {
    while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  });

  function project(files: Record<string, string>) {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "rpc-scan-")));
    const resolve = vi.fn(async (spec: string, importer: string): Promise<string | undefined> => {
      if (spec.startsWith(".")) return join(dirname(importer), spec + ".ts");
      if (spec.startsWith("app/")) return join(root, spec.slice(4) + ".ts");
      if (spec.startsWith("@/")) return join(root, spec.slice(2) + ".ts");
      if (spec === "linked" || spec === "renamed") return join(root, "linked/src/index.js");
      if (spec === "vendor") return join(root, "node_modules/vendor/server.js");
      if (spec === "loose") return "/nowhere/loose/index.js";
    });

    dirs.push(root);

    for (const [path, src] of Object.entries({ "package.json": "{}", ...files })) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), src);
    }

    const scan = (source: string, names?: string[], file = "api/posts.ts") =>
      scanModule(join(root, file), source, { resolve, read: file => files[file.slice(root.length + 1)] }, file => file.startsWith(join(root, "api")), names && new Set(names));

    return { root, resolve, scan };
  }

  const VENDOR = {
    "node_modules/vendor/package.json": pkg("vendor", REMOTE),
    "node_modules/vendor/remote.js": `export class Type {}`,
    "node_modules/@expressive/kinds/package.json": pkg("@expressive/kinds", { "./kind/rpc-runtime": { import: "./kind.remote.js" } }),
    "node_modules/@expressive/kinds/kind.remote.js": `class Kind {} export { Kind };`,
    "node_modules/plain/package.json": pkg("plain", "./index.js"),
    "node_modules/@expressive/plain/package.json": pkg("@expressive/plain", { ".": "./index.js" }),
  };
  const IMPORTS = `import { Type } from "vendor"; import { Kind } from "@expressive/kinds/kind";`;

  it("will take a class whose base its package's rpc-runtime exports, left on the server unless named", async () => {
    const { resolve, scan } = project(VENDOR);
    const source = `${IMPORTS} export class Post extends Type {} export class Tag extends Kind {} export class Lost extends Error {} export async function list() {}`;
    const remotes = [
      { name: "Post", from: "vendor/rpc-runtime", base: "Type" },
      { name: "Tag", from: "@expressive/kinds/kind/rpc-runtime", base: "Kind" },
    ];

    expect(await scan(source)).toEqual({ calls: ["list"], signatures: { list: [] }, errors: [{ name: "Lost" }], remotes, gate: false, problems: [] });
    expect(await scan(source, ["list"])).toMatchObject({ errors: [{ name: "Lost" }], remotes: [] });
    expect((await scan(source, ["list", "Tag"])).remotes).toEqual([remotes[1]]);
    expect(resolve).not.toHaveBeenCalledWith("vendor", expect.anything());
  });

  it("will not take a class whose base's package gives none, an Error or refused as before", async () => {
    const { scan } = project(VENDOR);
    const found = await scan(`import { Fault } from "plain"; import { Thing } from "@expressive/plain"; import { Kind } from "@expressive/kinds"; export class Bad extends Fault {} export class Cart extends Thing {} export class Tag extends Kind {}`);

    expect(found).toMatchObject({ errors: [{ name: "Bad" }], remotes: [] });
    expect(found.problems).toEqual(["Cart", "Tag"].map(name => `${name} is a class but not an Error - only error classes reach the client.`));
  });

  it("will still take a library's class as a gate, whatever its rpc-runtime", async () => {
    const { scan } = project(VENDOR);

    expect(await scan(`${IMPORTS} export default class Gate extends Kind {}`, undefined, "api/index.ts")).toMatchObject({ gate: true, remotes: [], problems: [] });
  });

  it("will list each class in source order, reaching the package through the app's own", async () => {
    const { scan } = project({ ...VENDOR, "api/base.ts": `import { Type as Record } from "vendor"; export class Base extends Record {}` });
    const from = "vendor/rpc-runtime";

    expect((await scan(`import { Base } from "./base"; class Mid extends Base {} export class Post extends Mid {}`)).remotes).toEqual([{ name: "Post", from, base: "Type" }]);
    expect((await scan(`${IMPORTS} class A extends Type {} class B extends A {} export { B, A };`)).remotes.map(({ name }) => name)).toEqual(["A", "B"]);
  });

  it("will name the remote class of its module that a class extends, where the client has both", async () => {
    const { scan } = project(VENDOR);
    const from = "vendor/rpc-runtime";
    const source = `${IMPORTS} export class A extends Type {} class Mid extends A {} export class B extends Mid {} export class C extends B {}`;
    const [A, B, C] = [{ name: "A", from, base: "Type" }, { name: "B", from, base: "Type", parent: "A" }, { name: "C", from, base: "Type", parent: "B" }];

    expect((await scan(source)).remotes).toEqual([A, B, C]);
    expect((await scan(source, ["A", "C"])).remotes).toEqual([A, { name: "C", from, base: "Type" }]);
  });

  it("will tell of each package.json and rpc-runtime file that decides whether a class is remote", async () => {
    const { root, scan } = project(VENDOR);
    const watch = vi.fn();

    await scanModule(join(root, "api/posts.ts"), `import { Type } from "vendor"; import { Fault } from "plain"; export class Post extends Type {} export class Bad extends Fault {}`, { resolve: async () => undefined, read: () => "", watch }, () => true);

    expect(watch.mock.calls.flat()).toEqual(["vendor/package.json", "vendor/remote.js", "plain/package.json"].map(path => join(root, "node_modules", path)));
    expect(await scan(`import { Type } from "vendor"; export class Post extends Type {}`)).toMatchObject({ problems: [] });
  });

  it("will follow a base through an alias and re-exports, as if imported from where it is declared", async () => {
    const { root, scan } = project({
      ...VENDOR,
      "node_modules/vendor/server.js": `export * from "./type";`,
      "node_modules/vendor/type.ts": `export class Type {}`,
      "api/fault.ts": `export class Fault extends Error {}`,
      "shared/entities.ts": `import { Type } from "vendor"; export class User extends Type {} const Made = make(); export { Made }; export type { Hidden } from "./none";`,
      "shared/own.ts": `export * from "./entities"; export let User;`,
      "shared/index.ts": `export type * from "./none"; export * as all from "./none"; export * from "plain"; export * from "./missing"; export * from "vendor"; export * from "./index"; export * from "@/shared/entities"; export * from "../api/fault"; export { type User as Typed, Type as Named } from "vendor";`,
      "shared/default.ts": `import { User } from "./entities"; import type { Type } from "vendor"; export default User; export { Type };`,
      "shared/missing.ts": `export {};`,
    });
    const remote = { from: "vendor/rpc-runtime", base: "Type" };
    const from = (path: string, name: string) => scan(`import { ${name} as Base } from "${path}"; export class Post extends Base {}`).then(found => found.problems[0] ?? found.remotes[0] ?? found.errors[0]);

    expect(await from("@/shared/entities", "User")).toEqual({ name: "Post", ...remote });
    expect(await from("@/shared/index", "User")).toEqual({ name: "Post", ...remote });
    expect(await from("../shared/index", "User")).toEqual({ name: "Post", ...remote });
    expect(await from("../shared/default", "default")).toEqual({ name: "Post", ...remote });
    expect(await from("@/shared/index", "Named")).toEqual({ name: "Post", ...remote });
    expect(await from("@/shared/index", "Type")).toEqual({ name: "Post", ...remote });
    expect(await from("@/shared/index", "Fault")).toEqual({ name: "Post", parent: { file: join(root, "api/fault.ts"), name: "Fault" } });

    for (const [path, name] of [["@/shared/entities", "Made"], ["@/shared/own", "User"], ["@/shared/index", "Hidden"], ["@/shared/index", "Typed"], ["../shared/default", "User"], ["../shared/default", "Type"], ["@/shared/index", "default"]])
      expect(await from(path, name)).toBe(`Post extends Base, which "${path}" does not export as a class.`);
  });

  it("will follow a base into a linked package without an rpc-runtime, and into the app by its own name", async () => {
    const { root, scan } = project({
      ...VENDOR,
      "package.json": pkg("app"),
      "shared/entities.ts": `import { Type } from "vendor"; export class User extends Type {}`,
      "linked/package.json": pkg("linked"),
      "linked/src/index.js": `import { Type } from "vendor"; import { Gone } from "./gone"; export class User extends Type {} export class Fault extends Error {} const Made = make(); export { Made, Gone }; export class Mixed extends mk() {} export class Local extends Made {} export class Deep extends Gone {} export class Plain {} export { Far } from "./far"; export * from "./far";`,
      "linked/src/far.ts": `export class Far extends mk() {} export class Star extends mk() {}`,
      "shared/value.ts": `export const Type = v.Type;`,
      "linked/src/gone.ts": `export {};`,
    });
    const from = (path: string, name: string) => scan(`import { ${name} as Base } from "${path}"; export class Post extends Base {}`);
    const User = { errors: [], remotes: [{ name: "Post", from: "vendor/rpc-runtime", base: "Type" }], problems: [] };

    expect(await from("app/shared/entities", "User")).toMatchObject(User);
    expect(await from("linked", "User")).toMatchObject(User);

    for (const name of ["Fault", "Made", "Gone", "Unknown", "Mixed", "Local", "Deep", "Far", "Star"]) expect(await from("linked", name)).toMatchObject({ errors: [{ name: "Post" }], remotes: [], problems: [] });

    expect((await from("linked", "Plain")).problems).toEqual(["Post is a class but not an Error - only error classes reach the client."]);
    expect((await from("app/shared/value", "Type")).problems).toEqual([`Post extends Base, which "app/shared/value" does not export as a class.`]);

    const watch = vi.fn();
    const entities = join(root, "shared/entities.ts");

    await scanModule(join(root, "api/posts.ts"), `import { User } from "../shared/entities"; export class Post extends User {}`, { resolve: async () => entities, read: file => readFileSync(file, "utf8"), watch }, () => true);
    expect(watch).toHaveBeenCalledWith(entities);
  });

  it("will find a package that is not installed by the package.json naming it above where it resolves", async () => {
    const { scan } = project({
      "linked/package.json": pkg("linked", { ".": "./src/index.js", "./rpc-runtime": "./src/remote.js" }),
      "linked/src/remote.js": `export class Type {}`,
    });
    const found = await scan(`import { Type } from "linked"; import { Type as Other } from "renamed"; import { Fault } from "missing"; import { Slip } from "loose"; export class Post extends Type {} export class Bad extends Other {} export class Worse extends Fault {} export class Odd extends Slip {}`);

    expect(found).toMatchObject({ errors: [{ name: "Bad" }, { name: "Worse" }, { name: "Odd" }], remotes: [{ name: "Post", from: "linked/rpc-runtime", base: "Type" }], problems: [] });
  });

  it("will take a class as remote only where the rpc-runtime exports its base, or may", async () => {
    const entry = async (source: string, others: Record<string, string> = {}, file = "remote.js") => {
      const { scan } = project({ "node_modules/vendor/package.json": pkg("vendor", { "./rpc-runtime": `./${file}` }), [`node_modules/vendor/${file}`]: source, ...others });
      const { errors, remotes, problems } = await scan(`import { Type } from "vendor"; export class Post extends Type {}`);

      return problems.length ? problems : remotes.length ? "remote" : errors;
    };
    const main = [{ name: "Post" }];

    expect(await entry(`export class Other {}`)).toEqual(main);
    expect(await entry(`export * as Other from "./type.js"; export * from "./type.js";`, { "node_modules/vendor/type.js": `export class Other {}` })).toEqual(main);
    expect(await entry(`export { Base as Type } from "./type.js";`)).toBe("remote");
    expect(await entry(`export * as Type from "./type.js";`)).toBe("remote");
    expect(await entry(`export * from "./type.js";`, { "node_modules/vendor/type.js": `export class Type {}` })).toBe("remote");
    expect(await entry(`export * from "./type.js";`, { "node_modules/vendor/type.js": `export * from "./deep.js";` })).toBe("remote");
    expect(await entry(`export * from "./type.js";`, { "node_modules/vendor/type.js": `export * from "./deep.js";`, "node_modules/vendor/deep.js": `export * from "./type.js"; export default class Type {}` })).toEqual(main);
    expect(await entry(`export * from "./type.js";`, { "node_modules/vendor/type.js": `export * from "./deep.js";`, "node_modules/vendor/deep.js": `export * from "./type.js"; export class Type {}` })).toBe("remote");
    expect(await entry(`export * from "./type.js";`, { "node_modules/vendor/type.js": `export * from "./deep.js"; export * from "other";`, "node_modules/vendor/deep.js": `export {};` })).toBe("remote");
    expect(await entry(`export type { Type } from "./type.ts"; export { type Type as Other } from "./type.ts"; export type * from "./type.ts"; export type * as Type from "./type.ts";`, { "node_modules/vendor/type.ts": `export class Type {}` }, "remote.ts")).toEqual(main);
    expect(await entry(`class Type {} export type { Type }; export { type Type as Other };`, {}, "remote.ts")).toEqual(main);
    expect(await entry(`export * from "./type";`)).toBe("remote");
    expect(await entry(`export * from "other";`)).toBe("remote");
    expect(await entry(`export * from "./type.cjs";`, { "node_modules/vendor/type.cjs": `exports.Type = class {};` })).toBe("remote");
  });

  it("will take a base the rpc-runtime leaves out exactly as a package's without one", async () => {
    const { root, scan } = project({ ...VENDOR, "node_modules/@expressive/kinds/package.json": pkg("@expressive/kinds", { "./rpc-runtime": "./kind.remote.js" }) });
    const source = (vendor: string, library: string) => `import { Type } from "vendor"; import { Fault } from "${vendor}"; import { Thing } from "${library}"; export class Post extends Type {} export class Bad extends Fault { detail = 1; } export class Worse extends Bad {} export class Cart extends Thing {}`;
    const listed = await scan(source("vendor", "@expressive/kinds"));

    expect(listed).toEqual(await scan(source("plain", "@expressive/plain")));
    expect(listed).toEqual({
      calls: [],
      signatures: {},
      errors: [{ name: "Bad" }, { name: "Worse", parent: { file: join(root, "api/posts.ts"), name: "Bad" } }],
      remotes: [{ name: "Post", from: "vendor/rpc-runtime", base: "Type" }],
      gate: false,
      problems: ["Bad declares `detail` - an error reply keeps those for its class and message; name the field otherwise.", "Cart is a class but not an Error - only error classes reach the client."],
    });
  });

  it("will read the rpc-runtime of the subpath a base is imported by, not one the package re-exports it from", async () => {
    const { scan } = project({
      "node_modules/store/package.json": pkg("store", { ".": "./index.js", "./types": "./types.js", "./types/rpc-runtime": "./types.remote.js" }),
      "node_modules/store/index.js": `export { Type } from "./types.js";`,
      "node_modules/store/types.remote.js": `export class Type {}`,
      "node_modules/plain/package.json": pkg("plain", "./index.js"),
    });
    const through = (spec: string) => scan(`import { Type } from "${spec}"; export class Post extends Type {}`);

    expect(await through("store")).toEqual(await through("plain"));
    expect(await through("store")).toMatchObject({ errors: [{ name: "Post" }], remotes: [] });
    expect((await through("store/types")).remotes).toEqual([{ name: "Post", from: "store/types/rpc-runtime", base: "Type" }]);
  });

  it("will refuse an rpc-runtime its package declares wrongly", async () => {
    const entry = async (files: Record<string, string>, exports: unknown = REMOTE) => {
      const { scan } = project({ "node_modules/vendor/package.json": pkg("vendor", exports), ...files });

      return (await scan(`import { Type } from "vendor"; export class Post extends Type {} export class Odd extends Undeclared {}`, [])).problems;
    };

    expect(await entry({})).toEqual(["vendor's rpc-runtime ./remote.js is missing."]);
    expect(await entry({ "node_modules/vendor/remote.js/index.js": `export class Type {}` })).toEqual(["vendor's rpc-runtime ./remote.js is missing."]);
    expect(await entry({ "node_modules/vendor/remote.js": `exports.Type = class {};` })).toEqual(["vendor's rpc-runtime must be an ES module."]);
    expect(await entry({}, { "./rpc-runtime": { require: "./x.cjs" } })).toEqual([`vendor's rpc-runtime names no file a client build loads - give it a browser, module, import or default target.`]);
    expect(await entry({ "secret.js": `export class Type {}` }, { "./rpc-runtime": "../../secret.js" })).toEqual([`vendor names "../../secret.js" as its rpc-runtime - an export target starts with "./" and stays inside the package.`]);
  });
});
