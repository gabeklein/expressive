import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { Model } from "@expressive/mvc";
import type { Sources } from "@expressive/rpc/vite";

import { apiErrors, problems, reservedApi, scanApi, scanCalls, verifyApi } from "./api";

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

const SOURCES: Sources = {
  resolve: async (spec, importer) => [".ts", ""].map(ext => join(dirname(importer), spec + ext)).find(file => existsSync(file)),
  read: file => readFileSync(file, "utf8"),
};

describe("scanApi", () => {
  it("will route index and plain-named modules by location, leaving _ names, tests and declarations out", () => {
    const root = project({
      "api/index.ts": GET,
      "api/logout.ts": GET,
      "api/auth.js": "export default () => {};",
      "api/account/index.jsx": GET,
      "api/account/me.ts": GET,
      "api/account/_store.ts": "export default {};",
      "api/_db/index.ts": GET,
      "api/account/me.test.ts": "",
      "api/account/me.spec.ts": "",
      "api/types.d.ts": "",
      "api/notes.md": "",
    });
    const { routes, problems } = scanApi(root);

    expect(problems).toEqual([]);
    expect(routes.map(({ name, path, index }) => [name, path, index])).toEqual([
      ["api/account/index.jsx", ["account"], true],
      ["api/account/me.ts", ["account", "me"], false],
      ["api/auth.js", ["auth"], false],
      ["api/index.ts", [], true],
      ["api/logout.ts", ["logout"], false],
    ]);
    expect(routes.at(-1)!.file).toBe(join(root, "api/logout.ts"));
  });

  it("will refuse two modules on one path, verbs beside a folder, and a name that reads as a param", () => {
    const { problems } = scanApi(project({
      "api/dev.ts": GET,
      "api/dev/index.ts": GET,
      "api/re.ts": "export { GET, type X, a as 'b c' } from './_store'; export type { Y } from './_store';",
      "api/re/index.ts": GET,
      "api/all.ts": "export * from './_store'; export type * from './types';",
      "api/all/index.ts": GET,
      "api/two.ts": GET,
      "api/two.tsx": GET,
      "api/log.ts": GET,
      "api/log/x.ts": GET,
      "api/:x.ts": GET,
    }));

    expect(problems).toEqual([
      "api/:x.ts: a name starting with : or * reads as a param - declare a Params export instead.",
      "api/all.ts exports `*` beside api/all/index.ts - a file beside its folder serves calls only. Move them to api/all/index.ts.",
      "api/dev.ts exports `GET` beside api/dev/index.ts - a file beside its folder serves calls only. Move them to api/dev/index.ts.",
      "api/re.ts exports `GET` beside api/re/index.ts - a file beside its folder serves calls only. Move them to api/re/index.ts.",
      "api/two.ts and api/two.tsx serve the same path - keep one.",
    ]);
  });

  it("will name what each old name became, and each plain file it would route, until no old names remain", () => {
    const files = {
      "api/(group)/a.ts": GET,
      "api/(about).ts": GET,
      "api/[...]/index.ts": GET,
      "api/photo/[id].ts": GET,
      "api/auth/[...].ts": GET,
      "api/store.ts": "export const db = {};",
      "api/account/index.ts": GET,
      "api/_db.ts": "export const db = {};",
    };

    const CATCH = "[...] is gone - a module's default answers its path and everything below it, so export default from a module named for the folder, or declare a rest param: export const Params = { path: [] as string[] }.";
    const old = scanApi(project({ ...files, "app/(home).tsx": "" }));

    expect(old.problems).toEqual([[
      "Plain file names route now, and these old names remain - rename each:",
      "  app/(home).tsx: a plain name is a route now - rename it home.tsx",
      "  api/(about).ts: a plain name is a route now - rename it about.ts",
      "  api/(group): a plain name is a route now - rename it group/",
      `  api/[...]: ${CATCH}`,
      `  api/auth/[...].ts: ${CATCH}`,
      '  api/photo/[id].ts: [id] is gone - declare the param in a module named for the folder, beside it: export const Params = { id: "" }. The folder\'s own routes win over it; for routes below the param, declare it on the folder\'s index instead.',
      "Once they're renamed, these plain files route too - prefix _ to keep one private:",
      "  api/store.ts → /api/store",
    ].join("\n")]);
    expect(old.routes.map(({ name }) => name)).toEqual(["api/account/index.ts", "api/store.ts"]);

    const { routes, problems } = scanApi(project({ "api/store.ts": files["api/store.ts"], "api/account/index.ts": GET, "api/_db.ts": "" }));

    expect([problems, routes.map(({ name }) => name)]).toEqual([[], ["api/account/index.ts", "api/store.ts"]]);
  });

  it("will route a module's Params below its name, and a folder below its index's, once per path a default leaves out", () => {
    const { routes, problems } = scanApi(project({
      "api/photo.ts": 'export const Params = { id: "" }; export const GET = () => 1;',
      "api/account/index.ts": 'export const Params = { id: "me" }; export const GET = () => 1;',
      "api/account/avatar.ts": "export const Params = { id: 0 }; export const GET = () => 1;",
      "api/account/files.ts": "export const Params = { path: [] as string[] }; export const GET = () => 1;",
      "api/account/_store.ts": "export default {};",
      "api/account/team/index.ts": GET,
    }));

    expect(problems).toEqual([]);
    expect(routes.map(({ name, path, index, numeric }) => [name, path, index, numeric])).toEqual([
      ["api/account/avatar.ts", ["account", ":id", "avatar", ":id~1"], false, ["id~1"]],
      ["api/account/files.ts", ["account", ":id", "files", "*"], false, undefined],
      ["api/account/index.ts", ["account"], true, undefined],
      ["api/account/index.ts", ["account", ":id"], true, undefined],
      ["api/account/team/index.ts", ["account", ":id", "team"], true, undefined],
      ["api/photo.ts", ["photo", ":id"], false, undefined],
    ]);
    expect(routes.at(-1)!.params).toEqual({ keys: [{ name: "id", kind: "string" }], names: ["id"] });
  });

  it("will refuse Params it can't read, and a rest in an index", () => {
    const { routes, problems } = scanApi(project({
      "api/photo.ts": "const base = {}; export const Params = { ...base }; export const GET = () => 1;",
      "api/docs/index.ts": "export const Params = { path: [] as string[] }; export const GET = () => 1;",
      "api/docs/page.ts": GET,
    }));

    expect(problems).toEqual([
      "api/docs/index.ts: a rest param takes the rest of the path, leaving none for the routes below - declare it on a leaf.",
      "api/photo.ts: Params can't spread - list each key in an object literal - the build reads its keys and values from the source.",
    ]);
    expect(routes.map(({ path }) => path)).toEqual([["docs"], ["docs", "page"], ["photo"]]);
  });

  it("will route a module with Params beside a folder of its name, and static names in the folder beside its param", () => {
    const { routes, problems } = scanApi(project({
      "api/convoy/index.ts": "export default () => {}; export const GET = () => 1;",
      "api/convoy.ts": 'export const Params = { id: "" }; export const GET = () => 1;',
      "api/convoy/maker.ts": 'export const Params = { id: "" }; export const GET = () => 1;',
    }));

    expect(problems).toEqual([]);
    expect(routes.map(({ name, path }) => [name, path])).toEqual([
      ["api/convoy/index.ts", ["convoy"]],
      ["api/convoy/maker.ts", ["convoy", "maker", ":id"]],
      ["api/convoy.ts", ["convoy", ":id"]],
    ]);
  });

  it("will route a call file beside a folder of the same name, its index serving the folder", () => {
    const { routes, problems } = scanApi(project({
      "api/account.ts": "export async function rename() {} export class Taken extends Error {}",
      "api/account/index.ts": "export default () => {}; export const GET = () => 1;",
    }));

    expect(problems).toEqual([]);
    expect(routes.map(({ name, path, index }) => [name, path, index])).toEqual([
      ["api/account/index.ts", ["account"], true],
      ["api/account.ts", ["account"], false],
    ]);
  });
});

describe("apiErrors", () => {
  it("will name modules whose exports break the rules, ignoring type exports", async () => {
    const root = project({
      "api/index.ts": "export default () => {}; export const spec = {};",
      "api/ok.ts": "export type Item = { id: string }; export interface Shape {} export const GET = () => 1;",
      "api/empty.ts": "export type Item = {};",
      "api/gate/index.ts": "import { Model } from '@expressive/mvc'; export default class Session extends Model {}",
    });

    expect(await apiErrors(root, SOURCES)).toEqual([
      "api/empty.ts: No handler - export GET, POST, PUT, PATCH, DELETE, OPTIONS, a default or an async function.",
      "api/gate/index.ts: A folder's default is its gate - a function, not a class: export default () => { Session.new() }",
      "api/index.ts: `spec` - api/index.ts's other exports are reserved; export only verbs and a default gate.",
    ]);
  });

  it("will leave _ helpers alone, whatever they export, and whether they parse", async () => {
    const root = project({
      "api/ok.ts": "import { db } from './_store'; export const GET = () => db;",
      "api/_store.ts": "export const db = {}; export default db; export const GET = () => 1;",
      "api/_lib/hello.ts": "export const GET = () => 1;",
      "api/_broken.ts": "export const x = (",
    });

    expect(await apiErrors(root, SOURCES)).toEqual([]);
  });

  it("will say a route without a handler re-exports with export *", async () => {
    expect(await apiErrors(project({ "api/x.ts": "export * from './_store';", "api/y.ts": "export * as all from './_store'; export type * from './_store';", "api/_store.ts": GET.replace("GET", "get") }), SOURCES)).toEqual([
      "api/x.ts: re-exports with `export *` - list the verbs by name: export { GET } from \"...\".",
      "api/y.ts: `all` is not a route export - export GET, POST, PUT, PATCH, DELETE, OPTIONS, a default, async functions or Error subclasses, and move helpers to a _ file beside it, like _helpers.ts. No handler - export GET, POST, PUT, PATCH, DELETE, OPTIONS, a default or an async function.",
    ]);
  });

  it("will refuse a module mixing verbs and calls, an index with calls, and a call named like a route in its folder", async () => {
    const root = project({
      "api/desk.ts": "export const GET = () => 1; export async function lock() {}",
      "api/gate/index.ts": "export default () => {}; export async function welcome() {}",
      "api/account.ts": "export async function rename() {} export async function avatar() {} export async function me() {}",
      "api/account/index.ts": "export default () => {}; export const GET = () => 1;",
      "api/account/rename.ts": GET,
      "api/account/avatar/index.ts": GET,
      "api/account/team.ts": 'export const Params = { id: "" }; export const GET = () => 1;',
      "api/vault.ts": "export class Sealed extends Error {} export class Open extends Error {} export async function open() {}",
      "api/vault/index.ts": "export class Sealed extends Error {} export default () => {};",
    });

    expect(await apiErrors(root, SOURCES)).toEqual([
      "api/account.ts: rename() matches the route api/account/rename.ts - rename one. avatar() matches the route api/account/avatar/index.ts - rename one.",
      "api/desk.ts: exports both verbs (`GET`) and calls (`lock`). Move the verbs to api/desk/index.ts and keep the calls here.",
      "api/gate/index.ts: exports calls (`welcome`), but an index serves its folder's verbs and gate. Move the calls to api/gate.ts.",
      "api/vault.ts: `Sealed` is also exported by api/vault/index.ts, and both would cross as /api/vault#Sealed - rename one.",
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
  it("will name exports a route does not read, reserving api/index.ts's", () => {
    expect(problems("api/a.ts", ["GET", "Get"], false, false, false)).toEqual(["`Get` is not a route export - export GET, POST, PUT, PATCH, DELETE, OPTIONS, a default, async functions or Error subclasses, and move helpers to a _ file beside it, like _helpers.ts."]);
    expect(problems("api/a.ts", ["default", "spec"], true, true, false)).toEqual(["`spec` - api/index.ts's other exports are reserved; export only verbs and a default gate."]);
    expect(problems("api/a.ts", ["default", "spec"], true, false, false)).toEqual(["`spec` is not a route export - export GET, POST, PUT, PATCH, DELETE, OPTIONS, a default, async functions or Error subclasses, and move helpers to a _ file beside it, like _helpers.ts."]);
  });

  it("will take Params beside verbs, but not beside calls or in api/index.ts", () => {
    const declared = new Set(["rename"]);

    expect(problems("api/a.ts", ["GET", "Params"], false, false, false)).toEqual([]);
    expect(problems("api/a.ts", ["Params", "rename"], false, false, false, declared, ["rename"])).toEqual(["exports Params beside calls - calls live on static paths; take the value as an argument."]);
    expect(problems("api/index.ts", ["GET", "Params"], true, true, false)).toEqual(["`Params` - api/index.ts's other exports are reserved; export only verbs and a default gate."]);
  });

  it("will refuse a class gate, a catch-all beside verbs and a module with no handler, but pass a gate alone", () => {
    expect(problems("api/a.ts", ["default"], true, false, true)).toEqual(["A folder's default is its gate - a function, not a class: export default () => { Session.new() }"]);
    expect(problems("api/a.ts", ["default", "GET"], false, false, false)).toEqual(["A default answers every method - export it or verbs, not both."]);
    expect(problems("api/a.ts", [], false, false, false)).toEqual(["No handler - export GET, POST, PUT, PATCH, DELETE, OPTIONS, a default or an async function."]);
    expect(problems("api/a.ts", [], true, false, false)).toEqual(["No handler - export GET, POST, PUT, PATCH, DELETE, OPTIONS, a default or an async function."]);
    expect(problems("api/a.ts", ["default"], true, false, false)).toEqual([]);
    expect(problems("api/a.ts", ["default", "GET"], true, false, false)).toEqual([]);
  });

  it("will refuse verbs or a default beside calls, and calls in an index, naming where each belongs", () => {
    const declared = new Set(["rename", "Taken"]);

    expect(problems("api/account.ts", ["GET", "rename", "Taken"], false, false, false, declared, ["rename"])).toEqual(["exports both verbs (`GET`) and calls (`rename`). Move the verbs to api/account/index.ts and keep the calls here."]);
    expect(problems("api/admin/desk.tsx", ["default", "rename"], false, false, false, declared, ["rename"])).toEqual(["exports both verbs (`default`) and calls (`rename`). Move the verbs to api/admin/desk/index.tsx and keep the calls here."]);
    expect(problems("api/gate/index.ts", ["default", "rename"], true, false, false, declared, ["rename"])).toEqual(["exports calls (`rename`), but an index serves its folder's verbs and gate. Move the calls to api/gate.ts."]);
    expect(problems("api/account.ts", ["rename", "Taken"], false, false, false, declared, ["rename"])).toEqual([]);
    expect(problems("api/index.ts", ["default", "rename"], true, false, false, declared, ["rename"])).toEqual(["exports calls (`rename`), but an index serves its folder's verbs and gate."]);
  });
});

describe("verifyApi", () => {
  it("will throw for a class gate, imported or not, and a handler that is not a function", () => {
    class Session extends Model {}
    const route = (index: boolean) => ({ name: "api/a.ts", path: ["a"], index });

    expect(() => verifyApi(route(true), { default: Session })).toThrow("api/a.ts: A folder's default is its gate - a function, not a class");
    expect(() => verifyApi(route(false), { GET: "hi" })).toThrow("api/a.ts: `GET` is not a function.");
    expect(() => verifyApi(route(false), { GET: () => {} })).not.toThrow();
  });

  it("will pass async functions and Error subclasses as calls, but not a sync function, another class or one in api/index.ts", () => {
    class Taken extends Error {}
    class Row {}
    const route = (path: string[], index = false) => ({ name: "api/a.ts", path, index });

    expect(() => verifyApi(route(["a"]), { async rename() {}, Taken })).not.toThrow();
    expect(() => verifyApi(route(["a"]), { GET: () => {}, async rename() {} })).toThrow("api/a.ts: exports both verbs (`GET`) and calls (`rename`).");
    expect(() => verifyApi(route(["a"]), { rename() {}, Row })).toThrow("api/a.ts: No handler - export GET, POST, PUT, PATCH, DELETE, OPTIONS, a default or an async function. rename() is not async - every call to it crosses the wire. Move helpers to a _ file beside the route. Row is a class but not an Error - only error classes reach the client.");
    expect(() => verifyApi(route([], true), { default: () => {}, async rename() {} })).toThrow("api/a.ts: `rename` - api/index.ts's other exports are reserved");
  });
});

describe("scanCalls", () => {
  it("will classify verbs, a default, calls, error classes and types, naming the rest", async () => {
    const root = project({
      "api/a.ts": "export const GET = () => 1; export type Row = {}; export class Taken extends Error {} export async function rename() {} export function sync() {} export const limit = 3; export { other } from './store';",
      "api/store.ts": "export async function other() {}",
    });
    const file = join(root, "api/a.ts");
    const { calls, errors, problems } = await scanCalls({ name: "api/a.ts", file, index: false, path: ["a"] }, readFileSync(file, "utf8"), SOURCES, () => false);

    expect([calls, errors]).toEqual([["rename"], [{ name: "Taken" }]]);
    expect(problems).toEqual([
      "`limit` is not a route export - export GET, POST, PUT, PATCH, DELETE, OPTIONS, a default, async functions or Error subclasses, and move helpers to a _ file beside it, like _helpers.ts.",
      "`other` is not a route export - export GET, POST, PUT, PATCH, DELETE, OPTIONS, a default, async functions or Error subclasses, and move helpers to a _ file beside it, like _helpers.ts.",
      "exports both verbs (`GET`) and calls (`rename`). Move the verbs to api/a/index.ts and keep the calls here.",
      "sync() is not async - every call to it crosses the wire. Move helpers to a _ file beside the route.",
    ]);
  });

  it("will word a class that is not an Error as verifyApi does at runtime", async () => {
    const root = project({ "api/a.ts": "export class Row {} export async function rename() {}" });
    const file = join(root, "api/a.ts");
    const { problems } = await scanCalls({ name: "api/a.ts", file, index: false, path: ["a"] }, readFileSync(file, "utf8"), SOURCES, () => false);

    expect(problems).toHaveLength(1);
    expect(() => verifyApi({ name: "api/a.ts", index: false, path: ["a"] }, { Row: class Row {}, async rename() {} })).toThrow(`api/a.ts: ${problems[0]}`);
  });
});
