import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { Model } from "@expressive/mvc";
import type { Sources } from "@expressive/rpc/vite";

import { apiErrors, forwardsOf, importErrors, problems, reservedApi, scanApi, scanCalls, verifyApi } from "./api";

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
  it("will keep dot-named entries, follow links, and pass over dangling ones", () => {
    const root = project({ "api/.well-known/x.ts": CALL, "api/.hidden.ts": CALL, "lib/keys.ts": CALL, "lib/sub/y.ts": CALL });

    symlinkSync(join(root, "lib/keys.ts"), join(root, "api/keys.ts"));
    symlinkSync(join(root, "lib/sub"), join(root, "api/sub"), "dir");
    symlinkSync(join(root, "gone.ts"), join(root, "api/.#keys.ts"));

    expect(scanApi(root).routes.map(({ name, path }) => [name, path])).toEqual([
      ["api/.hidden.ts", [".hidden"]],
      ["api/.well-known/x.ts", [".well-known", "x"]],
      ["api/keys.ts", ["keys"]],
      ["api/sub/y.ts", ["sub", "y"]],
    ]);
  });

  it("will list a folder under each name a link gives it", () => {
    const root = project({ "api/shared/a.ts": CALL, "api/v1/b.ts": CALL, "lib/c.ts": CALL });

    symlinkSync(join(root, "api/shared"), join(root, "api/a"), "dir");
    symlinkSync(join(root, "api/v1"), join(root, "api/v2"), "dir");
    for (const name of ["p", "q"]) symlinkSync(join(root, "lib"), join(root, `api/${name}`), "dir");

    expect(scanApi(root).routes.map(({ name }) => name)).toEqual(["api/a/a.ts", "api/p/c.ts", "api/q/c.ts", "api/shared/a.ts", "api/v1/b.ts", "api/v2/b.ts"]);
  });

  it("will end a loop of links at the folder it returns to", () => {
    const root = project({ "api/a.ts": CALL });

    for (const name of ["x", "y", "z"]) symlinkSync(join(root, "api"), join(root, `api/${name}`), "dir");

    expect(scanApi(root).routes.map(({ name }) => name)).toEqual(["api/a.ts"]);
  });

  it.skipIf(process.platform === "win32")("will read no pipe named like a module", () => {
    const root = project({ "api/a.ts": CALL });

    execFileSync("mkfifo", [join(root, "api/pipe.ts")]);

    expect(scanApi(root).routes.map(({ name }) => name)).toEqual(["api/a.ts"]);
  });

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
      ["api/account/index.jsx", ["account"], "call"],
      ["api/account/index.jsx", ["account"], "gate"],
      ["api/account/store.ts", ["account", "store"], "call"],
      ["api/account.ts", ["account"], "call"],
      ["api/index.ts", [], "call"],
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
      "api/(:y).ts: a name starting with : or * reads as a param - name it [name].ts.",
      "api/(log): a folder in api/ has a plain name - the route is (log).ts beside it, and log/ holds its helpers and its gate.",
      "api/(two).ts and api/(two).tsx serve the same path - keep one.",
      "api/:x.ts: a name starting with : or * reads as a param - name it [name].ts.",
      "api/two.ts and api/two.tsx serve the same path - keep one.",
    ]);
  });

  it("will route a [name] file or folder as a param, static names first, and a [...name] file as the rest", () => {
    const { routes, problems } = scanApi(project({
      "api/(photo).ts": GET,
      "api/photo/[id].ts": GET,
      "api/photo/(new).ts": GET,
      "api/photo/[id]/index.ts": GATE,
      "api/photo/[id]/(log).ts": GET,
      "api/[slug].ts": GET,
      "api/docs/[...path].ts": GET,
    }));

    expect(problems).toEqual([]);
    expect(routes.map(({ name, path, kind, rest }) => [name, path, kind, rest])).toEqual([
      ["api/(photo).ts", ["photo"], "route", undefined],
      ["api/[slug].ts", [":slug"], "route", undefined],
      ["api/docs/[...path].ts", ["docs", "*"], "route", "path"],
      ["api/photo/(new).ts", ["photo", "new"], "route", undefined],
      ["api/photo/[id]/(log).ts", ["photo", ":id", "log"], "route", undefined],
      ["api/photo/[id]/index.ts", ["photo", ":id"], "call", undefined],
      ["api/photo/[id]/index.ts", ["photo", ":id"], "gate", undefined],
      ["api/photo/[id].ts", ["photo", ":id"], "route", undefined],
    ]);
  });

  it("will refuse an index by a name that gates nothing", () => {
    const { problems } = scanApi(project({ "api/a/index.mjs": GATE, "api/b/index.cjs": GATE, "api/c/Index.ts": GATE, "api/d/index.tsx": GATE }));

    expect(problems).toEqual(["a/index.mjs", "b/index.cjs", "c/Index.ts"].map(name => `api/${name}: reads as the folder's gate, but isn't one - name it index.ts or index.js, an ES module.`));
  });

  it("will refuse a name that would break its path", () => {
    const { problems } = scanApi(project({ "api/a%41/index.ts": GATE, "api/b#.ts": GET, "api/c/ok.ts": GET }));

    expect(problems).toEqual([
      "api/a%41: a name in api/ can't hold \", :, *, #, ?, % or \\ - they would break its path; rename it.",
      "api/b#.ts: a name in api/ can't hold \", :, *, #, ?, % or \\ - they would break its path; rename it.",
    ]);
  });

  it("will refuse a param it can't name, a rest folder, one named twice on a path, and two in a folder", () => {
    const { routes, problems } = scanApi(project({
      "api/a/[].ts": GET,
      "api/a/[...].ts": GET,
      "api/a/[a-b].ts": GET,
      "api/b/[...rest]/index.ts": GATE,
      "api/c/[id]/[id].ts": GET,
      "api/d/[x].ts": GET,
      "api/d/[y]/(z).ts": GET,
      "api/e/[id].ts": GET,
      "api/e/[...id].ts": GET,
      "api/f/[id]/(g).ts": GET,
      "api/f/[...id].ts": GET,
      "api/h/[id].ts": GET,
      "api/h/[id]/(i).ts": GET,
      "api/(index).ts": GET,
      "api/(a)(b).ts": GET,
      "api/account/index.ts": GATE,
    }));

    expect(problems).toEqual([
      "api/(a)(b).ts: a route is named (name) - one plain name in parentheses, no brackets.",
      "api/(index).ts: index.ts gates its folder - serve the folder's own path from a route named for it, beside it: (<folder>).ts.",
      "api/a/[...].ts: a rest param needs a name - [...rest].ts.",
      "api/a/[].ts: a param needs a name - [id].ts.",
      "api/a/[a-b].ts: [a-b] names a field of this - use letters, digits, _ or $, not starting with a digit.",
      "api/b/[...rest]: a rest param takes the rest of the path, leaving none for a folder - serve it from a route, [...rest].ts.",
      "api/c/[id]/[id].ts: [id] is a param above it already - rename one.",
      "api/d/[x].ts and api/d/[y]/ each take the segment after /api/d - a folder holds one param; keep one.",
      "api/e/[...id].ts and api/e/[id].ts each take the segment after /api/e - a folder holds one param; keep one.",
      "api/f/[...id].ts and api/f/[id]/ each take the segment after /api/f - a folder holds one param; keep one.",
    ]);
    expect(routes.map(({ name }) => name)).toEqual(["api/account/index.ts", "api/account/index.ts", "api/d/[x].ts", "api/d/[y]/(z).ts", "api/e/[...id].ts", "api/e/[id].ts", "api/f/[...id].ts", "api/f/[id]/(g).ts", "api/h/[id]/(i).ts", "api/h/[id].ts"]);
  });

  it("will route a route, its calls and its folder's gate on one path", () => {
    const { routes, problems } = scanApi(project({
      "api/(convoy).ts": GET,
      "api/convoy.ts": CALL,
      "api/convoy/index.ts": GATE,
      "api/convoy/(maker).ts": GET,
    }));

    expect(problems).toEqual([]);
    expect(routes.map(({ name, path, kind }) => [name, path, kind])).toEqual([
      ["api/(convoy).ts", ["convoy"], "route"],
      ["api/convoy/(maker).ts", ["convoy", "maker"], "route"],
      ["api/convoy/index.ts", ["convoy"], "call"],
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
      "api/(y).ts: No handler - export GET, POST, PUT, PATCH, DELETE, OPTIONS or a default.",
    ]);
  });

  it("will refuse verbs in a plain module and an error class twice on a gate's and route's path", async () => {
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
      "api/desk.ts: exports `GET`, but a plain module is code, never served - a route is named (name): move them to api/(desk).ts.",
      "api/vault/index.ts: `Sealed` is also exported by api/(vault).ts, and both would cross as /api/vault#Sealed - rename one.",
    ]);
  });
});

describe("reservedApi", () => {
  it("will name what would serve /api beside an api/ folder, in any case", () => {
    const files = { "app/(api)/": "", "app/(api).tsx": "", "app/(api).js": "", "public/api/": "", "app/api/": "", "app/api.tsx": "", "app/(apis).tsx": "", "app/(api).css": "" };

    expect(reservedApi(project({ ...files, "api/index.ts": GET }))).toEqual([
      "app/(api) would serve /api, which belongs to the api/ folder - move it.",
      "app/(api).js would serve /api, which belongs to the api/ folder - move it.",
      "app/(api).tsx would serve /api, which belongs to the api/ folder - move it.",
      "public/api would serve /api, which belongs to the api/ folder - move it.",
    ]);
    expect(reservedApi(project({ "app/(API).tsx": "", "app/(Api)/": "", "public/Api/": "", "api/index.ts": GET }))).toEqual([
      "app/(API).tsx would serve /api, which belongs to the api/ folder - move it.",
      "app/(Api) would serve /api, which belongs to the api/ folder - move it.",
      "public/Api would serve /api, which belongs to the api/ folder - move it.",
    ]);
    expect(reservedApi(project({ "api/index.ts": GET }))).toEqual([]);
    expect(reservedApi(project(files))).toEqual([]);
  });
});

describe("problems", () => {
  it("will let a gate, a route or a plain module export anything beside what it serves", () => {
    expect(problems("api/(a).ts", ["GET", "helper", "rename"], "route", false, false)).toEqual([]);
    expect(problems("api/index.ts", ["default", "spec", "rename"], "gate", true, false)).toEqual([]);
    expect(problems("api/a.ts", ["rename", "spec", "default", "Params"], "call", false, false)).toEqual([]);
  });

  it("will refuse a gate's or a route's export that differs from a served name by case, and HEAD", () => {
    expect(problems("api/(a).ts", ["GET", "post", "params", "HEAD"], "route", false, false)).toEqual(["`post` is not served - did you mean `POST`?", "`HEAD` is not served - GET answers HEAD."]);
    expect(problems("api/a/index.ts", ["Default", "Head"], "gate", false, false)).toEqual(["`Default` is not served - did you mean `default`?"]);
    expect(problems("api/a.ts", ["params", "head"], "call", false, false)).toEqual([]);
  });

  it("will refuse a stale Params on a route or gate, naming the [name] that replaced it", () => {
    const stale = "export const Params is gone - a param is a [name] folder or file on the path, api/photo/[id].ts, and its handlers and gates read it on this: export function GET(this: { id: string }).";

    expect(problems("api/(a).ts", ["GET", "Params"], "route", false, false)).toEqual([stale]);
    expect(problems("api/a/index.ts", ["Params"], "gate", false, false)).toEqual([stale]);
  });

  it("will refuse a class gate, a default beside verbs, and a gate or route with nothing it serves", () => {
    expect(problems("api/a/index.ts", ["default"], "gate", false, true)).toEqual(["A folder's default is its gate - a function, not a class: export default () => { Session.new() }"]);
    expect(problems("api/(a).ts", ["default", "GET"], "route", false, false)).toEqual(["A default answers every method - export it or verbs, not both."]);
    expect(problems("api/(a).ts", [], "route", false, false)).toEqual(["No handler - export GET, POST, PUT, PATCH, DELETE, OPTIONS or a default."]);
    expect(problems("api/a/index.ts", ["default"], "gate", false, false)).toEqual([]);
  });

  it("will refuse verbs in a gate or plain module, naming where they belong", () => {
    expect(problems("api/account.ts", ["GET", "rename", "Taken"], "call", false, false)).toEqual(["exports `GET`, but a plain module is code, never served - a route is named (name): move them to api/(account).ts."]);
    expect(problems("api/admin/desk.tsx", ["POST", "default"], "call", false, false)).toEqual(["exports `POST`, but a plain module is code, never served - a route is named (name): move them to api/admin/(desk).tsx."]);
    expect(problems("api/gate/index.ts", ["default", "GET", "rename"], "gate", false, false)).toEqual(["exports `GET`, but an index doesn't serve its folder's own path - serve them from a route named for it: api/(gate).ts."]);
    expect(problems("api/index.ts", ["GET", "rename"], "gate", true, false)).toEqual(["exports `GET`, but an index doesn't serve its folder's own path - serve them from a route named for it: api/(<name>).ts."]);
    expect(problems("api/account.ts", ["rename", "Taken"], "call", false, false)).toEqual([]);
  });
});

describe("verifyApi", () => {
  it("will throw for a class gate, imported or not, and a handler that is not a function", () => {
    class Session extends Model {}

    expect(() => verifyApi({ name: "api/a/index.ts", path: ["a"], kind: "gate" }, { default: Session })).toThrow("api/a/index.ts: A folder's default is its gate - a function, not a class");
    expect(() => verifyApi({ name: "api/a/index.ts", path: ["a"], kind: "gate" }, {})).toThrow("api/a/index.ts: Has no gate");
    expect(() => verifyApi({ name: "api/(a).ts", path: ["a"], kind: "route" }, { GET: "hi" })).toThrow("api/(a).ts: `GET` is not a function.");
    expect(() => verifyApi({ name: "api/(a).ts", path: ["a"], kind: "route" }, { GET: () => {} })).not.toThrow();
  });

  it("will pass helpers and classes in any module, refusing only a plain module's verbs", () => {
    class Taken extends Error {}
    class Row {}
    const call = { name: "api/a.ts", path: ["a"], kind: "call" as const };

    expect(() => verifyApi(call, { async rename() {}, Taken })).not.toThrow();
    expect(() => verifyApi(call, { GET: () => {}, async rename() {} })).toThrow("api/a.ts: exports `GET`, but a plain module is code");
    expect(() => verifyApi(call, { rename() {}, Row, limit: 3, default: () => {} })).not.toThrow();
    expect(() => verifyApi({ name: "api/(a).ts", path: ["a"], kind: "route" }, { GET: () => {}, helper() {}, async buy() {}, Taken })).not.toThrow();
    expect(() => verifyApi({ name: "api/a/index.ts", path: ["a"], kind: "gate" }, { default: () => {}, async allowed() {}, Taken, Row })).not.toThrow();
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

  it("will pass a gate's class and helpers, exposing only its error classes", async () => {
    const root = project({ "api/a/index.ts": "export class Row {} export class Denied extends Error {} export async function allowed() { return true; } export const roles = []; export default () => {};" });
    const file = join(root, "api/a/index.ts");
    const scan = await scanCalls({ name: "api/a/index.ts", file, kind: "gate", path: ["a"] }, readFileSync(file, "utf8"), SOURCES, () => false);

    expect([scan.calls, scan.errors, scan.problems]).toEqual([[], [{ name: "Denied" }], []]);
  });

  it("will expose a route's error classes but no calls, passing its other functions", async () => {
    const root = project({ "api/(a).ts": "export class Taken extends Error {} export const GET = () => 1; export async function buy() {} export function help() {}" });
    const file = join(root, "api/(a).ts");
    const scan = await scanCalls({ name: "api/(a).ts", file, kind: "route", path: ["a"] }, readFileSync(file, "utf8"), SOURCES, () => false);

    expect([scan.calls, scan.errors, scan.problems]).toEqual([[], [{ name: "Taken" }], []]);
  });
});

describe("remote classes", () => {
  const STORE = {
    "node_modules/store/package.json": `{ "name": "store", "exports": { ".": "./index.js", "./rpc-runtime": "./remote.js" } }`,
    "node_modules/store/remote.js": "export class Table {}",
  };

  it("will take a call module's remote classes beside its calls, and none of a gate or a route", async () => {
    const root = project({
      ...STORE,
      "api/a.ts": "import { Table, Fault } from 'store'; export class Note extends Table {} export class Draft extends Note {} export class Bad extends Fault {} export class Row {} export async function list() {}",
      "api/(b).ts": "import { Table } from 'store'; export class Note extends Table {} export const GET = () => 1;",
      "api/b/index.ts": "import { Table } from 'store'; export class Note extends Table {} export default () => {};",
      "api/c.ts": "export class Row {} export async function list() {}",
    });
    const scan = (name: string, kind: "call" | "route" | "gate", path = ["a"]) => scanCalls({ name, file: join(root, name), kind, path }, readFileSync(join(root, name), "utf8"), SOURCES, () => true);
    const Note = { name: "Note", from: "store/rpc-runtime", base: "Table" };

    expect(await scan("api/a.ts", "call")).toMatchObject({ calls: ["list"], errors: [{ name: "Bad" }], remotes: [Note, { ...Note, name: "Draft", parent: "Note" }], problems: [] });
    expect(await scan("api/c.ts", "call")).toMatchObject({ calls: ["list"], remotes: [], problems: [] });
    expect(await scan("api/(b).ts", "route")).toMatchObject({ calls: [], errors: [], remotes: [], problems: [] });
    expect(await scan("api/b/index.ts", "gate")).toMatchObject({ remotes: [], problems: [] });
  });
});

describe("an index", () => {
  const none = "Has no gate - an index is its folder's gate, export default () => { ... }. Without one it may hold only calls and classes for the app's pages.";

  it("will be calls alone without a default, and gate its folder with one, re-exported or in a file that doesn't parse", () => {
    const { routes } = scanApi(project({
      "app.tsx": "export default () => null;",
      "api/index.ts": CALL,
      "api/a/index.ts": "export { default } from './gate';",
      "api/b/index.ts": "export default (",
    }));

    expect(routes.filter(({ kind }) => kind === "gate").map(({ name }) => name)).toEqual(["api/a/index.ts", "api/b/index.ts"]);
  });

  it("will be a gate in a project without pages, failing where it has none", async () => {
    const root = project({ "api/a/index.ts": CALL, "api/b/index.ts": "export default () => {};" });

    expect(await apiErrors(root, SOURCES)).toEqual([expect.stringContaining("api/a/index.ts: Has no gate")]);
  });

  it("will fail with anything a page couldn't import, a misspelled default or verbs, each reported once", async () => {
    const root = project({
      "app.tsx": "export default () => null;",
      "api/a/index.ts": "function gate() {}",
      "api/b/index.ts": "export const Default = () => {};",
      "api/c/index.ts": "export default () => {}; export const GET = () => 1;",
      "api/d/index.ts": "export async function get() {} export async function post() {}",
      "api/e/index.ts": "export * from '../d';",
      "api/f/index.ts": "export const defualt = () => {}; const limit = 1; export { limit };",
      "api/g/index.ts": "export class Taken extends Error {} export async function list() {}",
      "api/h/index.ts": "export { gate } from '../gate';",
      "api/i/index.ts": "export type Row = { id: string };",
      "api/j/index.ts": "export const gate = () => {}; export async function list() {}",
      "api/k/index.ts": "export const [gate] = [() => {}]; export async function list() {}",
    });

    expect(await apiErrors(root, SOURCES)).toEqual([
      `api/a/index.ts: ${none}`,
      "api/b/index.ts: `Default` is not served - did you mean `default`?",
      "api/c/index.ts: exports `GET`, but an index doesn't serve its folder's own path - serve them from a route named for it: api/(c).ts.",
      `api/f/index.ts: ${none}`,
      `api/j/index.ts: ${none}`,
      `api/k/index.ts: ${none}`,
    ]);
  });
});

describe("forwardsOf", () => {
  it("will list re-exported values, leaving types and a default out", () => {
    const source = `import { a, type T } from "./a"; import * as g from "./g"; const local = 1; export { a as b, T, local, g };
      export { c, type U, default } from "./c"; export { d as "a name" } from "./d"; export type { V } from "./c"; export type * from "./c"; export * as e from "./e"; export * from "./f";`;

    expect(forwardsOf("api/index.ts", source)).toEqual([
      { name: "b", take: "a", from: "./a" },
      { name: "g", take: "*", from: "./g" },
      { name: "c", take: "c", from: "./c" },
      { name: "a name", take: "d", from: "./d" },
      { name: "e", take: "*", from: "./e" },
      { take: "*", from: "./f" },
    ]);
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
    expect(importErrors(route, ["a-b", "also moved"], scan, [], [])).toEqual([...typed, "\"a-b\" is not an identifier - the client stub could not export it.", "`also moved` is re-exported from another module - only a call, Error or remote class declared in api/ crosses that way."]);
    expect(importErrors(route, "*", scan, [], [])).toEqual([...typed, generator, "\"a-b\" is not an identifier - the client stub could not export it."]);
    expect(importErrors(route, ["moved"], scan, [], [])).toEqual([...typed, "`moved` is re-exported from another module - only a call, Error or remote class declared in api/ crosses that way."]);
    expect(importErrors(route, ["moved"], scan, [], [], "a `_` module")).toEqual([...typed, "`moved` is re-exported from another module - a call is declared in the module the client imports it from."]);
  });

  it("will refuse a value the client imports where a type shares its name", async () => {
    const root = project({ "api/a.ts": "export const User = {}; export type User = { name: string }; export type Row = {};" });
    const file = join(root, "api/a.ts");
    const route = { name: "api/a.ts", file, kind: "call" as const, path: ["a"] };
    const scan = await scanCalls(route, readFileSync(file, "utf8"), SOURCES, () => false);

    expect(importErrors(route, ["User", "Row"], scan, [], [])).toEqual(["`User` is not a call - the client imports only async functions, Error classes and types from a plain module."]);
  });

  const route = (path: string[], kind: "call" | "route" = "call", name = `api/${path.join("/")}.ts`) => ({ name, file: name, path, kind });
  const scan = { calls: ["rename", "avatar"], signatures: {}, errors: [{ name: "Taken" }, { name: "Sealed" }], remotes: [{ name: "Note", from: "store/rpc-runtime", base: "Table" }], problems: [] };

  it("will pass imported calls and error classes, and refuse any other name", () => {
    expect(importErrors(route(["account"]), ["rename", "Taken", "Note"], scan, [], [])).toEqual([]);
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
    expect(importErrors(route(["room", ":id", "notes"]), ["rename", "Taken"], scan, [], [])).toEqual(["rename() - a call can't sit below a [name] folder, which it has no page URL to fill from; move it to a static path and take the value as an argument."]);
    expect(importErrors(route(["room", ":id", "notes"]), ["Taken"], { ...scan, problems: ["broken"] }, [], [])).toEqual(["broken"]);
  });

  it("will refuse an imported remote class below an api [name] folder by its address, or named like a route, and pass one in a _ module there", () => {
    const routes = [route(["account", "note"], "route", "api/account/(note).ts")];

    expect(importErrors(route(["room", ":id", "notes"]), "*", { ...scan, calls: [] }, [], [])).toEqual(["Note is served at /api/room/:id/notes/note, below a [name] folder of api/, which no page URL fills - move it to a static path."]);
    expect(importErrors(route(["room", ":id", "notes"]), ["Note"], scan, [], [], "a `_` module")).toEqual([]);
    expect(importErrors(route(["account"]), ["Note"], scan, routes, [])).toEqual(["Note is served at /api/account/note, where api/account/(note).ts is - rename one."]);
    expect(importErrors(route(["account"]), ["Note"], scan, [], [[route(["account"], "call", "api/account/index.ts"), ["Note"]]])).toEqual(["`Note` is also exported by api/account/index.ts, and both would cross as /api/account#Note - rename one."]);

    const note = "Note is served at /api/account/note, ";
    const beside: [ReturnType<typeof route>, string[]] = [route(["account"], "call", "api/account/index.ts"), ["note"]];

    expect(importErrors(route(["account"]), ["Note"], scan, [route(["account", "note", "tags"])], [])).toEqual([`${note}where api/account/note/tags.ts is - rename one.`]);
    expect(importErrors(route(["account"]), ["Note"], { ...scan, calls: ["note"] }, [], [])).toEqual([`${note}as note is - rename one.`]);
    expect(importErrors(route(["account"]), ["Note"], { ...scan, calls: ["note"] }, [], [], "a `_` module")).toEqual(["Note is served at /account/note, as note is - rename one."]);
    expect(importErrors(route(["account"]), ["Note"], { ...scan, remotes: [...scan.remotes, { ...scan.remotes[0], name: "NOTE" }] }, [], [])).toEqual([`${note}as NOTE is - rename one.`]);
    expect(importErrors(route(["account"]), ["Note"], scan, [], [beside])).toEqual(["`Note` is also exported by api/account/index.ts, and both would cross as /api/account#Note - rename one."]);
  });
});
