import { describe, expect, it, vi } from "vitest";

import { DECLARED, scanModule, type Sources } from "./scan";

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

  it("will not take an unrelated class named HttpError as an error", async () => {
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
    expect(found.remotes).toEqual([{ name: "Closed", from: "@expressive/other", base: "HttpError" }]);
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

  it("will leave a base from a package to say how its class crosses, an Error if it does not", async () => {
    const { errors, remotes } = await scan(`import type { Issue } from "zod"; import * as z from "zod"; import zod, { ZodError } from "zod"; export class Invalid extends ZodError {}`);

    expect(errors).toEqual([]);
    expect(remotes).toEqual([{ name: "Invalid", from: "zod", base: "ZodError" }]);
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

  it("will refuse a class with no base to say how it crosses", async () => {
    const { problems, remotes } = await scan(`${HTTP} ${MVC}
      export class Cart extends Model {}
      export class Plain {}
      export class Store extends Map {}
      export class Request extends Current {}
    `);

    expect(remotes).toEqual([{ name: "Cart", from: "@expressive/mvc", base: "Model" }]);
    expect(problems).toEqual([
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

  it("will refuse an imported default, which it cannot check", async () => {
    expect((await scan(`import { guard } from "../lib/guard"; export default guard;`, "/app/api/index.ts")).problems).toEqual([DECLARED]);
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
  const VENDOR = `import { Type } from "vendor"; import { Kind } from "@expressive/kinds";`;

  function remote(source: string, names?: string[], others: Record<string, string> = {}) {
    const sources: Sources = {
      resolve: async (spec, importer) => {
        if (spec.startsWith(".")) return new URL(spec, `file://${importer}`).pathname + ".ts";
        if (/^[@#]\/?lib\//.test(spec)) return spec.replace(/^[@#]\/?/, "/app/") + ".ts";
      },
      read: file => others[file],
    };

    return scanModule("/app/api/posts.ts", source, sources, file => file.startsWith("/app/api/"), names && new Set(names));
  }

  it("will take a class whose base is a package's, left on the server unless named", async () => {
    const source = `${VENDOR} export class Post extends Type {} export class Tag extends Kind {} export class Lost extends Error {} export async function list() {}`;
    const remotes = [{ name: "Post", from: "vendor", base: "Type" }, { name: "Tag", from: "@expressive/kinds", base: "Kind" }];

    expect(await remote(source)).toEqual({ calls: ["list"], signatures: { list: [] }, errors: [{ name: "Lost" }], remotes, gate: false, problems: [] });
    expect((await remote(source, ["list"])).remotes).toEqual([]);
    expect((await remote(source, ["list", "Tag"])).remotes).toEqual([remotes[1]]);
  });

  it("will list each class after the parent it extends, however they are exported", async () => {
    const { remotes } = await remote(`${VENDOR} class A extends Type {} class B extends A {} export { B, A };`);

    expect(remotes).toEqual([{ name: "A", from: "vendor", base: "Type" }, { name: "B", from: "vendor", base: "Type", parent: { file: "/app/api/posts.ts", name: "A" } }]);
  });

  it("will follow a base an alias resolves into the app, as a relative import", async () => {
    const others = {
      "/app/lib/errors.ts": `export class AppError extends Error {}`,
      "/app/lib/kinds.ts": `import { Type } from "vendor"; export class Kind extends Type {}`,
    };
    const { errors, remotes, problems } = await remote(`import { AppError } from "@/lib/errors"; import { Kind } from "#lib/kinds"; export class Bad extends AppError {} export class Post extends Kind {}`, undefined, others);

    expect(errors).toEqual([{ name: "Bad" }]);
    expect(remotes).toEqual([{ name: "Post", from: "vendor", base: "Type" }]);
    expect(problems).toEqual([]);
  });

  it("will note the fields an error reply keeps, to refuse once the base proves an Error", async () => {
    const { remotes, problems } = await remote(`${VENDOR} export class Bad extends Type { detail = 1; constructor(public type: string) { super(); } } export class Fine extends Type { label = 1; }`);

    expect(remotes).toEqual([{ name: "Bad", from: "vendor", base: "Type", reserved: ["detail", "type"] }, { name: "Fine", from: "vendor", base: "Type" }]);
    expect(problems).toEqual([]);
  });

  it("will take a class based on a Node built-in as an error, verified when the server loads it", async () => {
    const { errors, remotes } = await remote(`import { EventEmitter } from "node:events"; export class Odd extends EventEmitter {}`);

    expect([errors, remotes]).toEqual([[{ name: "Odd" }], []]);
  });

  it("will take a class reaching a package's base through the app's own, under its exported parent", async () => {
    const others = { "/app/api/base.ts": `import { Type as Record } from "vendor"; export class Base extends Record {}` };
    const { remotes, problems } = await remote(`import { Base } from "./base"; class Mid extends Base {} export class Post extends Mid {}`, undefined, others);

    expect(remotes).toEqual([{ name: "Post", from: "vendor", base: "Type", parent: { file: "/app/api/base.ts", name: "Base" } }]);
    expect(problems).toEqual([]);
  });
});
