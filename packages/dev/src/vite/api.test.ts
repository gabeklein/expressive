import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { Model } from "@expressive/mvc";
import type { Sources } from "@expressive/rpc/vite";

import { apiErrors, importErrors, problems, reservedApi, scanApi, scanCalls, verifyApi } from "./api";

const dirs: string[] = [];

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "api-"));
  dirs.push(root);

  for (const [path, src] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(path.endsWith("/") ? full : dirname(full), { recursive: true });
    if (!path.endsWith("/")) writeFileSync(full, src);
  }

  return root;
}

const GET = "export const GET = () => 1;";

const GATE = "export default () => {};";

const CALL = "export async function rename() {}";

const SOURCES: Sources = {
  resolve: async (spec, importer) => [".ts", ""].map(ext => join(dirname(importer), spec + ext)).find(file => existsSync(file)),
  read: file => readFileSync(file, "utf8"),
};

describe("scanApi", () => {
  it("will take an index as its folder's gate, a (name) as a route and any other module as plain, leaving tests and declarations out", () => {
    const root = project({
      "api/index.ts": GATE,
      "api/(logout).ts": GET,
      "api/(auth).js": "export default () => {};",
      "api/account.ts": CALL,
      "api/account/index.jsx": GATE,
      "api/account/(me).ts": GET,
      "api/account/store.ts": "export default {};",
      "api/account/me.test.ts": "",
      "api/account/me.spec.ts": "",
      "api/types.d.ts": "",
      "api/notes.md": "",
    });
    const { routes, problems } = scanApi(root);

    expect(problems).toEqual([]);
    expect(routes.map(({ name, path, kind }) => [name, path, kind])).toEqual([
      ["api/(auth).js", ["auth"], "route"],
      ["api/(logout).ts", ["logout"], "route"],
      ["api/account/(me).ts", ["account", "me"], "route"],
      ["api/account/index.jsx", ["account"], "gate"],
      ["api/account/store.ts", ["account", "store"], "call"],
      ["api/account.ts", ["account"], "call"],
      ["api/index.ts", [], "gate"],
    ]);
    expect(routes[1].file).toBe(join(root, "api/(logout).ts"));
  });

  it("will refuse two modules of a kind on one path, a (name) folder, and a name that reads as a param", () => {
    const { problems } = scanApi(project({
      "api/(two).ts": GET,
      "api/(two).tsx": GET,
      "api/two.ts": CALL,
      "api/two.tsx": CALL,
      "api/(log)/(x).ts": GET,
      "api/:x.ts": GET,
      "api/(:y).ts": GET,
    }));

    expect(problems).toEqual([
      "api/(:y).ts: a name starting with : or * reads as a param - name the route (name).ts and declare a Params export.",
      "api/(log): a folder in api/ has a plain name - the route is (log).ts beside it, and log/ holds its helpers and its gate.",
      "api/(two).ts and api/(two).tsx serve the same path - keep one.",
      "api/:x.ts: a name starting with : or * reads as a param - name the route (name).ts and declare a Params export.",
      "api/two.ts and api/two.tsx serve the same path - keep one.",
    ]);
  });

  it("will name what each bracketed name became", () => {
    const { routes, problems } = scanApi(project({
      "api/[...]/index.ts": GET,
      "api/photo/[id].ts": GET,
      "api/auth/[...].ts": GET,
      "api/auth/[...rest].ts": GET,
      "api/[slug].ts": GET,
      "api/(index).ts": GET,
      "api/(a)(b).ts": GET,
      "api/account/index.ts": GATE,
    }));

    expect(problems).toEqual([
      "api/(a)(b).ts: a route is named (name) - one plain name in parentheses, no brackets.",
      "api/(index).ts: index.ts gates its folder - serve the folder's own path from a route named for it, beside it: (<folder>).ts.",
      "api/[...]: [...] is gone - a route's default answers its path and everything below it, so export default from (<folder>).ts, or declare a rest param on it: export const Params = { path: [] as string[] }.",
      'api/[slug].ts: [slug] is gone - api/ has no root param. Move it into a folder: api/(<folder>).ts with export const Params = { slug: "" }.',
      "api/auth/[...].ts: [...] is gone - a route's default answers its path and everything below it, so export default from (<folder>).ts, or declare a rest param on it: export const Params = { path: [] as string[] }.",
      "api/auth/[...rest].ts: [...rest] is gone - declare a rest param on a route named for the folder, beside it as (<folder>).ts: export const Params = { rest: [] as string[] }.",
      'api/photo/[id].ts: [id] is gone - declare the param in a module named for the folder, beside it as (<folder>).ts: export const Params = { id: "" }. The folder\'s own routes win over it; for routes below the param, declare it on the folder\'s index instead.',
    ]);
    expect(routes.map(({ name }) => name)).toEqual(["api/account/index.ts"]);
  });

  it("will route a module's Params below its name, and a folder below its index's, once per path a default leaves out", () => {
    const { routes, problems } = scanApi(project({
      "api/(photo).ts": 'export const Params = { id: "" }; export const GET = () => 1;',
      "api/account/index.ts": 'export const Params = { id: "me" }; export default () => {};',
      "api/account/(avatar).ts": "export const Params = { id: 0 }; export const GET = () => 1;",
      "api/account/(files).ts": "export const Params = { path: [] as string[] }; export const GET = () => 1;",
      "api/account/team/index.ts": GATE,
    }));

    expect(problems).toEqual([]);
    expect(routes.map(({ name, path, kind, numeric }) => [name, path, kind, numeric])).toEqual([
      ["api/(photo).ts", ["photo", ":id"], "route", undefined],
      ["api/account/(avatar).ts", ["account", ":id", "avatar", ":id~1"], "route", ["id~1"]],
      ["api/account/(files).ts", ["account", ":id", "files", "*"], "route", undefined],
      ["api/account/index.ts", ["account"], "gate", undefined],
      ["api/account/index.ts", ["account", ":id"], "gate", undefined],
      ["api/account/team/index.ts", ["account", ":id", "team"], "gate", undefined],
    ]);
    expect(routes[0].params).toEqual({ keys: [{ name: "id", kind: "string" }], names: ["id"] });
  });

  it("will refuse Params it can't read, and a rest in an index", () => {
    const { routes, problems } = scanApi(project({
      "api/(photo).ts": "const base = {}; export const Params = { ...base }; export const GET = () => 1;",
      "api/docs/index.ts": "export const Params = { path: [] as string[] }; export default () => {};",
      "api/docs/(page).ts": GET,
    }));

    expect(problems).toEqual([
      "api/(photo).ts: Params can't spread - list each key in an object literal - the build reads its keys and values from the source.",
      "api/docs/index.ts: a rest param takes the rest of the path, leaving none for the routes below - declare it on a route.",
    ]);
    expect(routes.map(({ path }) => path)).toEqual([["photo"], ["docs", "page"], ["docs"]]);
  });

  it("will route a route, its calls and its folder's gate on one path", () => {
    const { routes, problems } = scanApi(project({
      "api/(convoy).ts": 'export const Params = { id: "" }; export const GET = () => 1;',
      "api/convoy.ts": CALL,
      "api/convoy/index.ts": GATE,
      "api/convoy/(maker).ts": 'export const Params = { id: "" }; export const GET = () => 1;',
    }));

    expect(problems).toEqual([]);
    expect(routes.map(({ name, path, kind }) => [name, path, kind])).toEqual([
      ["api/(convoy).ts", ["convoy", ":id"], "route"],
      ["api/convoy/(maker).ts", ["convoy", "maker", ":id"], "route"],
      ["api/convoy/index.ts", ["convoy"], "gate"],
      ["api/convoy.ts", ["convoy"], "call"],
    ]);
  });
});

describe("apiErrors", () => {
  it("will name modules whose exports break the rules, ignoring type exports", async () => {
    const root = project({
      "api/index.ts": "export default () => {}; export const spec = {};",
      "api/(ok).ts": "export type Item = { id: string }; export interface Shape {} export const GET = () => 1;",
      "api/(empty).ts": "export type Item = {};",
      "api/gate/index.ts": "import { Model } from '@expressive/mvc'; export default class Session extends Model {}",
    });

    expect(await apiErrors(root, SOURCES)).toEqual([
      "api/(empty).ts: No handler - export GET, POST, PUT, PATCH, DELETE, OPTIONS or a default.",
      "api/gate/index.ts: A folder's default is its gate - a function, not a class: export default () => { Session.new() }",
      "api/index.ts: `spec` is not a gate export - move helpers to a plain module beside it, like helpers.ts.",
    ]);
  });

  it("will leave plain modules alone, whatever they export but verbs, and whether they parse", async () => {
    const root = project({
      "api/(ok).ts": "import { db } from './store'; export const GET = () => db;",
      "api/store.ts": "export const db = {}; export default db; export function helper() {} export class Row {} export const Params = {};",
      "api/lib/hello.ts": "export async function hidden() {} export const limit = 3;",
      "api/broken.ts": "export const x = (",
      "api/old.ts": "export const GET = () => 1;",
    });

    expect(await apiErrors(root, SOURCES)).toEqual(["api/old.ts: exports `GET`, but a plain module is code, never served - a route is named (name): move them to api/(old).ts."]);
  });

  it("will say a route without a handler re-exports with export *", async () => {
    expect(await apiErrors(project({ "api/(x).ts": "export * from './store';", "api/(y).ts": "export * as all from './store'; export type * from './store';", "api/store.ts": GET.replace("GET", "get") }), SOURCES)).toEqual([
      "api/(x).ts: re-exports with `export *` - list the verbs by name: export { GET } from \"...\".",
      "api/(y).ts: No handler - export GET, POST, PUT, PATCH, DELETE, OPTIONS or a default. `all` is not a route export - move helpers to a plain module beside it, like helpers.ts.",
    ]);
  });

  it("will refuse verbs in a plain module, calls in a gate or route, and an error class twice on a gate's and route's path", async () => {
    const root = project({
      "api/desk.ts": "export const GET = () => 1; export async function lock() {}",
      "api/gate/index.ts": "export default () => {}; export async function welcome() {}",
      "api/(shop).ts": "export const GET = () => 1; export async function buy() {}",
      "api/account.ts": "export async function rename() {} export async function avatar() {} export async function me() {}",
      "api/account/index.ts": GATE,
      "api/account/(rename).ts": GET,
      "api/account/avatar.ts": CALL,
      "api/vault.ts": "export class Sealed extends Error {} export async function open() {}",
      "api/(vault).ts": "export class Sealed extends Error {} export const GET = () => 1;",
      "api/vault/index.ts": "export class Sealed extends Error {} export default () => {};",
    });

    expect(await apiErrors(root, SOURCES)).toEqual([
      "api/(shop).ts: exports calls (`buy`), but a route serves HTTP. Move the calls to api/shop.ts.",
      "api/desk.ts: exports `GET`, but a plain module is code, never served - a route is named (name): move them to api/(desk).ts.",
      "api/gate/index.ts: exports calls (`welcome`), but an index only gates its folder. Move the calls to api/gate.ts.",
      "api/vault/index.ts: `Sealed` is also exported by api/(vault).ts, and both would cross as /api/vault#Sealed - rename one.",
    ]);
  });
});

describe("reservedApi", () => {
  it("will name what would serve /api beside an api/ folder, in any case", () => {
    const files = { "app/api/": "", "app/api.tsx": "", "app/api.ts": "", "public/api/": "", "app/apis.tsx": "", "app/_api.tsx": "" };

    expect(reservedApi(project({ ...files, "api/index.ts": GET }))).toEqual([
      "app/api would serve /api, which belongs to the api/ folder - move it.",
      "app/api.ts would serve /api, which belongs to the api/ folder - move it.",
      "app/api.tsx would serve /api, which belongs to the api/ folder - move it.",
      "public/api would serve /api, which belongs to the api/ folder - move it.",
    ]);
    expect(reservedApi(project({ "app/API.tsx": "", "public/Api/": "", "api/index.ts": GET }))).toEqual([
      "app/API.tsx would serve /api, which belongs to the api/ folder - move it.",
      "public/Api would serve /api, which belongs to the api/ folder - move it.",
    ]);
    expect(reservedApi(project({ "api/index.ts": GET }))).toEqual([]);
    expect(reservedApi(project(files))).toEqual([]);
  });
});

describe("problems", () => {
  it("will name exports a module's kind does not read", () => {
    expect(problems("api/(a).ts", ["GET", "Get"], "route", false, false)).toEqual(["`Get` is not a route export - move helpers to a plain module beside it, like helpers.ts."]);
    expect(problems("api/index.ts", ["default", "spec"], "gate", true, false)).toEqual(["`spec` is not a gate export - move helpers to a plain module beside it, like helpers.ts."]);
    expect(problems("api/a.ts", ["rename", "spec", "default", "Params"], "call", false, false, new Set(["rename"]), ["rename"])).toEqual([]);
  });

  it("will take Params on a route or a folder's gate, but not in api/index.ts", () => {
    expect(problems("api/(a).ts", ["GET", "Params"], "route", false, false)).toEqual([]);
    expect(problems("api/a/index.ts", ["Params"], "gate", false, false)).toEqual([]);
    expect(problems("api/index.ts", ["default", "Params"], "gate", true, false)).toEqual(["exports Params, but api/ has no root param - declare it on a folder's index."]);
  });

  it("will refuse a class gate, a default beside verbs, and a gate or route with nothing it serves", () => {
    expect(problems("api/a/index.ts", ["default"], "gate", false, true)).toEqual(["A folder's default is its gate - a function, not a class: export default () => { Session.new() }"]);
    expect(problems("api/(a).ts", ["default", "GET"], "route", false, false)).toEqual(["A default answers every method - export it or verbs, not both."]);
    expect(problems("api/(a).ts", [], "route", false, false)).toEqual(["No handler - export GET, POST, PUT, PATCH, DELETE, OPTIONS or a default."]);
    expect(problems("api/a/index.ts", [], "gate", false, false)).toEqual(["No gate - export default () => { ... }."]);
    expect(problems("api/a/index.ts", ["default"], "gate", false, false)).toEqual([]);
  });

  it("will refuse verbs in a gate or plain module and calls in a gate or route, naming where each belongs", () => {
    const declared = new Set(["rename", "Taken"]);

    expect(problems("api/account.ts", ["GET", "rename", "Taken"], "call", false, false, declared, ["rename"])).toEqual(["exports `GET`, but a plain module is code, never served - a route is named (name): move them to api/(account).ts."]);
    expect(problems("api/admin/desk.tsx", ["POST", "default"], "call", false, false)).toEqual(["exports `POST`, but a plain module is code, never served - a route is named (name): move them to api/admin/(desk).tsx."]);
    expect(problems("api/gate/index.ts", ["default", "GET", "rename"], "gate", false, false, declared, ["rename"])).toEqual([
      "exports `GET`, but an index only gates its folder - serve them from a route named for it: api/(gate).ts.",
      "exports calls (`rename`), but an index only gates its folder. Move the calls to api/gate.ts.",
    ]);
    expect(problems("api/index.ts", ["GET", "rename"], "gate", true, false, declared, ["rename"])).toEqual([
      "exports `GET`, but an index only gates its folder - serve them from a route named for it: api/(<name>).ts.",
      "exports calls (`rename`), but an index only gates its folder.",
    ]);
    expect(problems("api/(account).ts", ["GET", "rename"], "route", false, false, declared, ["rename"])).toEqual(["exports calls (`rename`), but a route serves HTTP. Move the calls to api/account.ts."]);
    expect(problems("api/account.ts", ["rename", "Taken"], "call", false, false, declared, ["rename"])).toEqual([]);
  });
});

describe("verifyApi", () => {
  it("will throw for a class gate, imported or not, and a handler that is not a function", () => {
    class Session extends Model {}

    expect(() => verifyApi({ name: "api/a/index.ts", path: ["a"], kind: "gate" }, { default: Session })).toThrow("api/a/index.ts: A folder's default is its gate - a function, not a class");
    expect(() => verifyApi({ name: "api/(a).ts", path: ["a"], kind: "route" }, { GET: "hi" })).toThrow("api/(a).ts: `GET` is not a function.");
    expect(() => verifyApi({ name: "api/(a).ts", path: ["a"], kind: "route" }, { GET: () => {} })).not.toThrow();
  });

  it("will pass a plain module's helpers and classes, refusing only its verbs, and a gate's class that is not an Error", () => {
    class Taken extends Error {}
    class Row {}
    const call = { name: "api/a.ts", path: ["a"], kind: "call" as const };

    expect(() => verifyApi(call, { async rename() {}, Taken })).not.toThrow();
    expect(() => verifyApi(call, { GET: () => {}, async rename() {} })).toThrow("api/a.ts: exports `GET`, but a plain module is code");
    expect(() => verifyApi(call, { rename() {}, Row, limit: 3, default: () => {} })).not.toThrow();
    expect(() => verifyApi({ name: "api/(a).ts", path: ["a"], kind: "route" }, { GET: () => {}, helper() {}, Taken })).toThrow("api/(a).ts: `helper` is not a route export - move helpers to a plain module beside it, like helpers.ts.");
    expect(() => verifyApi({ name: "api/a/index.ts", path: ["a"], kind: "gate" }, { default: () => {}, Taken, Row })).toThrow("api/a/index.ts: Row is a class but not an Error - only error classes reach the client.");
  });
});

describe("scanCalls", () => {
  it("will classify a plain module's calls and error classes, leaving the rest alone", async () => {
    const root = project({
      "api/a.ts": "export type Row = {}; export class Taken extends Error {} export async function rename() {} export function sync() {} export const limit = 3; export { other } from './store';",
      "api/store.ts": "export async function other() {}",
    });
    const file = join(root, "api/a.ts");
    const { calls, errors, problems } = await scanCalls({ name: "api/a.ts", file, kind: "call", path: ["a"] }, readFileSync(file, "utf8"), SOURCES, () => false);

    expect([calls, errors]).toEqual([["rename"], [{ name: "Taken" }]]);
    expect(problems).toEqual([]);
  });

  it("will word a gate's class that is not an Error as verifyApi does at runtime", async () => {
    const root = project({ "api/a/index.ts": "export class Row {} export default () => {};" });
    const file = join(root, "api/a/index.ts");
    const { problems } = await scanCalls({ name: "api/a/index.ts", file, kind: "gate", path: ["a"] }, readFileSync(file, "utf8"), SOURCES, () => false);

    expect(problems).toHaveLength(1);
    expect(() => verifyApi({ name: "api/a/index.ts", kind: "gate", path: ["a"] }, { Row: class Row {}, default: () => {} })).toThrow(`api/a/index.ts: ${problems[0]}`);
  });

  it("will expose a route's error classes but no calls, and name its other functions", async () => {
    const root = project({ "api/(a).ts": "export class Taken extends Error {} export const GET = () => 1; export async function buy() {} export function help() {}" });
    const file = join(root, "api/(a).ts");
    const scan = await scanCalls({ name: "api/(a).ts", file, kind: "route", path: ["a"] }, readFileSync(file, "utf8"), SOURCES, () => false);

    expect([scan.calls, scan.errors, scan.problems]).toEqual([[], [{ name: "Taken" }], [
      "exports calls (`buy`), but a route serves HTTP. Move the calls to api/a.ts.",
      "`help` is not a route export - move helpers to a plain module beside it, like helpers.ts.",
    ]]);
  });
});

describe("importErrors", () => {
  it("will report a plain module's problem with an export, or a re-exported call, only where the client imports it", async () => {
    const root = project({
      "api/a.ts": "export async function* stream() {} export async function ok() {} export { moved, moved as 'also moved' } from './impl'; export type { Row } from './impl'; type Local = 1; export { type Local }; async function dashed() {} export { dashed as 'a-b' }; export class Taken extends Error {} export class Typed extends Error { type = 'x'; }",
      "api/impl.ts": "export async function moved() {} export type Row = {};",
    });
    const file = join(root, "api/a.ts");
    const route = { name: "api/a.ts", file, kind: "call" as const, path: ["a"] };
    const scan = await scanCalls(route, readFileSync(file, "utf8"), SOURCES, () => false);
    const generator = "stream() is a generator - a call answers one value; return an array, or stream it from a route.";

    const typed = scan.problems;

    expect([scan.calls, typed.length]).toEqual([["ok"], 1]);
    expect(await apiErrors(root, SOURCES)).toEqual([`api/a.ts: ${typed[0]}`]);
    expect(importErrors(route, ["ok", "Taken", "Row", "Local"], scan, [], [])).toEqual(typed);
    expect(importErrors(route, ["stream"], scan, [], [])).toEqual([...typed, generator]);
    expect(importErrors(route, ["a-b", "also moved"], scan, [], [])).toEqual([...typed, "\"a-b\" is not an identifier - the client stub could not export it.", "`also moved` is re-exported from another module - a call is declared in the module the client imports it from."]);
    expect(importErrors(route, "*", scan, [], [])).toEqual([...typed, generator, "\"a-b\" is not an identifier - the client stub could not export it."]);
    expect(importErrors(route, ["moved"], scan, [], [])).toEqual([...typed, "`moved` is re-exported from another module - a call is declared in the module the client imports it from."]);
  });

  it("will refuse a value the client imports where a type shares its name", async () => {
    const root = project({ "api/a.ts": "export const User = {}; export type User = { name: string }; export type Row = {};" });
    const file = join(root, "api/a.ts");
    const route = { name: "api/a.ts", file, kind: "call" as const, path: ["a"] };
    const scan = await scanCalls(route, readFileSync(file, "utf8"), SOURCES, () => false);

    expect(importErrors(route, ["User", "Row"], scan, [], [])).toEqual(["`User` is not a call - the client imports only async functions, Error classes and types from a plain module."]);
  });

  const route = (path: string[], kind: "call" | "route" = "call", name = `api/${path.join("/")}.ts`) => ({ name, file: name, path, kind });
  const scan = { calls: ["rename", "avatar"], signatures: {}, errors: [{ name: "Taken" }, { name: "Sealed" }], problems: [] };

  it("will pass imported calls and error classes, and refuse any other name", () => {
    expect(importErrors(route(["account"]), ["rename", "Taken"], scan, [], [])).toEqual([]);
    expect(importErrors(route(["account"]), ["helper", "default"], scan, [], [])).toEqual([
      "`helper` is not a call - the client imports only async functions, Error classes and types from a plain module.",
      "`default` is not a call - the client imports only async functions, Error classes and types from a plain module.",
    ]);
  });

  it("will refuse an imported call under a param or named like a route, and an error class a gate or route on its path exports too", () => {
    const routes = [route(["account", "avatar"], "route", "api/account/(avatar).ts")];
    const gate = { ...route(["account"], "route", "api/account/index.ts"), kind: "gate" as const };

    expect(importErrors(route(["account"]), ["rename"], scan, routes, [])).toEqual([]);
    expect(importErrors(route(["account"]), "*", scan, routes, [[gate, ["Sealed"]]])).toEqual([
      "avatar() matches the route api/account/(avatar).ts - rename one.",
      "`Sealed` is also exported by api/account/index.ts, and both would cross as /api/account#Sealed - rename one.",
    ]);
    expect(importErrors(route(["room", ":id", "notes"]), ["rename", "Taken"], scan, [], [])).toEqual(["rename() - a call can't sit below a folder with Params, which it has no page URL to fill from; move it to a static path and take the value as an argument."]);
    expect(importErrors(route(["room", ":id", "notes"]), ["Taken"], { ...scan, problems: ["broken"] }, [], [])).toEqual(["broken"]);
  });
});
