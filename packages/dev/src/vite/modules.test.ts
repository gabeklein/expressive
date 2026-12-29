import { afterEach, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { routeModules, stubbed, type Kept } from "./modules";

const WEB = "@expressive/web";
const PACKAGES = fileURLToPath(new URL("../../../", import.meta.url));
const SOURCES = {
  alias: [
    { find: /^@expressive\/(?!dev\/(?:fetch|node)$)([^/]+)$/, replacement: `${PACKAGES}$1/src` },
    { find: /^@expressive\/(?!dev\/(?:fetch|node)$)([^/]+)\/(.+)$/, replacement: `${PACKAGES}$1/src/$2` },
    { find: /^~\/(.*)$/, replacement: "/lib/$1" },
  ],
};

const dirs: string[] = [];

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "modules-"));
  dirs.push(root);

  for (const [file, source] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), source);
  }

  return root;
}

it("will import route modules in Node with the app's aliases, api/ and the built server app left empty", async () => {
  const root = project({
    "lib/shared.ts": "export const shared = 'shared';",
    "api/room.ts": "throw new Error('server code ran');",
    "app/(room).tsx": `
      import { Route } from "@expressive/dev";
      import app from "@expressive/dev/fetch";
      import { enter } from "../api/room";
      import { shared } from "~/shared";
      export default class Room extends Route {
        id = "";
        label = shared;
        render() { return <h1>{String(enter)} {String(app)}</h1>; }
      }
    `,
    "app/(broke).tsx": "throw new Error('broke'); export default () => null;",
    "app/(login).tsx": `import { Component } from "@expressive/mvc"; export default class Login extends Component {}`,
    "app/sheet.module.css": ".title { color: red; }",
    "app/plain.css": "body { margin: 0; }",
    "app/(styled).tsx": `import "./plain.css"; import sheet from "./sheet.module.css"; export default () => <h1 className={sheet.title} />; export const title = sheet.title;`,
  });
  const modules = routeModules(root, WEB, { resolve: SOURCES });
  const [room, broke, login, styled] = await modules.load(["(room)", "(broke)", "(login)", "(styled)"].map(name => join(root, `app/${name}.tsx`)));
  const Room = (room as { module: { default: new () => { label: string; id: string } } }).module.default;

  expect(new Room()).toMatchObject({ label: "shared", id: "" });
  expect((broke as { error: Error }).error.message).toBe("broke");
  expect((styled as { module: { title: string } }).module.title).toBe("title");
  expect([room, login].map(each => (each as { component: boolean }).component)).toEqual([true, true]);
  expect([...await modules.exports("export const a = 1; export default 2;", "/x.ts")]).toEqual(["a", "default"]);
});

it("will load a page of JSX from a package without the platform, with the app's", async () => {
  const root = project({
    "site/node_modules/@expressive/web/package.json": JSON.stringify({ name: WEB, type: "module", exports: { ".": "./index.js", "./*": "./index.js" } }),
    "site/node_modules/@expressive/web/index.js": "export const jsx = type => type; export const jsxDEV = jsx;",
    "site/app/index.tsx": 'export { default, shown } from "../../ui/button";',
    "ui/button.tsx": "export default () => null; export const shown = <b />;",
  });
  const [page] = await routeModules(join(root, "site"), WEB).load([join(root, "site/app/index.tsx")]);

  expect(page).toMatchObject({ module: { shown: "b" } });
});

it("will load a route module once for reads that share loads, until a file it evaluated changes", async () => {
  const root = project({
    "lib/shared.ts": "export const shared = 'first';",
    "app/(room).tsx": `import { shared } from "~/shared"; export default () => null; export const label = shared;`,
    "app/(login).tsx": "export default () => null; export const label = 'login';",
  });
  const kept: Kept = [];
  const read = (names: string[], mode?: string) => routeModules(root, WEB, { resolve: { ...SOURCES }, mode }, undefined, kept).load(names.map(name => join(root, `app/(${name}).tsx`)));

  await new Promise(done => setTimeout(done, 20));

  const [room] = await read(["room"]);
  const [login, again] = await read(["login", "room"]);

  expect(login).toMatchObject({ module: { label: "login" } });
  expect(again).toBe(room);
  writeFileSync(join(root, "lib/shared.ts"), "export const shared = 'second';");

  const [second] = await read(["room"]);

  expect(second).toMatchObject({ module: { label: "second" } });
  expect((await read(["room"], "staging"))[0]).not.toBe(second);

  const [staged] = await read(["room"], "staging");

  rmSync(join(root, "lib/shared.ts"));

  expect(staged).toHaveProperty("module");
  expect((await read(["room"], "staging"))[0]).toHaveProperty("error");
});

it("will load again for a read after one that failed", async () => {
  const root = project({ "app/(broke).tsx": "throw new Error('broke');" });
  const { load } = routeModules(root, WEB, {}, undefined, []);
  const broke = join(root, "app/(broke).tsx");

  await new Promise(done => setTimeout(done, 20));

  const [first] = await load([broke]);
  const [second] = await load([broke]);

  expect(first).toHaveProperty("error");
  expect(second).toHaveProperty("error");
  expect(second).not.toBe(first);
});

it("will leave api/ empty where an app plugin resolves to it directly", async () => {
  const root = project({
    "api/room.ts": "throw new Error('server code ran');",
    "app/(room).tsx": `import { enter } from "~api/room"; export default () => null; export const kind = typeof enter;`,
  });

  writeFileSync(join(root, "vite.config.ts"), `export default { plugins: [{ name: "api-paths", enforce: "pre", resolveId: id => (id === "~api/room" ? ${JSON.stringify(join(root, "api/room.ts"))} : undefined) }] };`);

  const [room] = await routeModules(root, WEB, { resolve: SOURCES }).load([join(root, "app/(room).tsx")]);

  expect(room).toMatchObject({ module: { kind: "undefined" } });
});

it("will read the app's .env into import.meta.env, as a build does", async () => {
  const root = project({
    ".env": "VITE_NAME=from env\nSECRET=kept out",
    "config/.env": "APP_NAME=from config dir",
    "app/(about).tsx": "export default () => null; export const name = import.meta.env.VITE_NAME; export const secret = import.meta.env.SECRET;",
  });
  const about = join(root, "app/(about).tsx");
  const [plain] = await routeModules(root, WEB, { resolve: SOURCES }).load([about]);

  expect(plain).toMatchObject({ module: { name: "from env", secret: undefined } });

  writeFileSync(about, "export default () => null; export const name = import.meta.env.APP_NAME;");
  writeFileSync(join(root, "vite.config.ts"), `export default { envDir: "config", envPrefix: "APP_" };`);

  const [configured] = await routeModules(root, WEB, { resolve: SOURCES }).load([about]);

  expect(configured).toMatchObject({ module: { name: "from config dir" } });

  writeFileSync(join(root, "vite.config.ts"), "export default { envDir: false };");

  const [none] = await routeModules(root, WEB, { resolve: SOURCES }).load([about]);

  expect(none).toMatchObject({ module: { name: undefined } });
});

it("will mark no default a Component where the app can't import @expressive/mvc", async () => {
  const root = project({ "app/(plain).tsx": "export default class Plain {}" });
  const [plain] = await routeModules(root, WEB).load([join(root, "app/(plain).tsx")]);

  expect(plain).toMatchObject({ component: false });
});

it("will read route modules under the app's vite.config and mode, with the plugins a build applies less the host's own", async () => {
  const root = project({
    "vite.config.ts": `export default ({ mode }) => ({
      define: { __LABEL__: JSON.stringify("from define " + mode) },
      plugins: [
        [{ name: "words", resolveId: id => (id === "virtual:words" ? "\\0words" : undefined), load: id => (id === "\\0words" ? "export default 'from plugin';" : undefined) }],
        { name: "expressive", resolveId: () => { throw new Error("host plugin ran"); } },
        { name: "served", apply: "serve", resolveId: () => { throw new Error("serve plugin ran"); } },
        { name: "unbuilt", apply: ({}, env) => env.command !== "build" || env.isSsrBuild, resolveId: () => { throw new Error("unbuilt plugin ran"); } },
        { name: "built", apply: "build", resolveId: id => (id === "virtual:built" ? "\\0built" : undefined), load: id => (id === "\\0built" ? "export default 'built';" : undefined), buildEnd() { globalThis.ended = "buildEnd"; }, closeBundle() { globalThis.ended = "closeBundle"; } },
        { name: "expressive-extra", apply: ({}, env) => env.command === "build", resolveId: id => (id === "virtual:extra" ? "\\0extra" : undefined), load: id => (id === "\\0extra" ? "export default 'extra';" : undefined) },
        false,
      ],
    });`,
    "app/(about).tsx": `import words from "virtual:words"; import built from "virtual:built"; import extra from "virtual:extra"; export default () => null; export const label = __LABEL__; export const mode = import.meta.env.MODE; export { words, built, extra };`,
  });
  const [about] = await routeModules(root, WEB, { resolve: SOURCES, mode: "staging" }).load([join(root, "app/(about).tsx")]);

  expect((about as { module: object }).module).toMatchObject({ label: "from define staging", mode: "staging", words: "from plugin", built: "built", extra: "extra" });
  expect((globalThis as { ended?: string }).ended).toBeUndefined();
});

it("will import route modules with app/'s _ modules left empty", async () => {
  const root = project({
    "app/(admin)/_index.ts": "throw new Error('server code ran'); export async function save() {}",
    "app/(admin)/_audit.ts": "throw new Error('named module ran');",
    "app/(admin)/index.tsx": `import { save } from "./_index"; import * as audit from "./_audit"; export default () => <h1>{String(save)} {Object.keys(audit).length}</h1>;`,
  });
  const [admin] = await routeModules(root, WEB, { resolve: SOURCES }).load([join(root, "app/(admin)/index.tsx")]);

  expect(typeof (admin as { module: { default: unknown } }).module.default).toBe("function");
});

it("will stub a _ file of any kind as an empty module, never parsing it as what its name says", async () => {
  const root = project({
    "app/_data.json": "{ not json",
    "app/(admin)/index.tsx": `import data from "../_data.json"; export default () => <h1>{String(data)}</h1>;`,
  });
  const [admin] = await routeModules(root, WEB, { resolve: SOURCES }).load([join(root, "app/(admin)/index.tsx")]);

  expect(typeof (admin as { module: { default: unknown } }).module.default).toBe("function");
});

it("will import a route module that extends a class a server module exports", async () => {
  const root = project({
    "api/orders.ts": "throw new Error('server code ran'); class Odd {} export class Late extends Error {} export class Error {} export { Odd as if, Odd as 'a-b' }; export async function list() {}",
    "app/(admin)/_index.ts": "export class Shut extends Error {}",
    "app/(admin)/index.tsx": `
      import { Late, Error as Named, if as Odd, "a-b" as Dashed } from "../../api/orders?raw";
      import * as orders from "../../api/orders";
      import { Shut } from "./_index";

      class TooLate extends Late {}
      class Locked extends Shut {}

      export const found = [typeof Named, typeof Odd, typeof Dashed, Late.name, new TooLate() instanceof Error, Object.keys(orders).sort().join()];
      export default () => <h1>{TooLate.name} {Locked.name}</h1>;
    `,
  });
  const [admin] = await routeModules(root, WEB, { resolve: SOURCES }).load([join(root, "app/(admin)/index.tsx")]);

  expect((admin as { error?: unknown }).error).toBeUndefined();
  expect((admin as { module: { found: unknown } }).module.found).toEqual(["function", "function", "function", "Late", true, "Error,Late,a-b,default,if"]);
});

it("will import a route module that extends a server module's remote class or calls its statics later, and fail one calling a static as it loads", async () => {
  const root = project({
    "api/notes.ts": "import { Table } from 'store'; export class Note extends Table {}",
    "app/index.tsx": `
      import { Note } from "../api/notes";

      class Shown extends Note {}

      export const later = () => Shown.all();
      export default () => <h1>{Shown.name}</h1>;
    `,
    "app/(eager).tsx": `
      import { Note } from "../api/notes";

      export const rows = await Note.all();
      export default () => null;
    `,
  });
  const [page, eager] = await routeModules(root, WEB, { resolve: SOURCES }).load([join(root, "app/index.tsx"), join(root, "app/(eager).tsx")]);

  expect((page as { error?: unknown }).error).toBeUndefined();
  expect((eager as { error: Error }).error.message).toBe("Note.all is read at generation, where a server module's class is blank - read it, or await a Query on the class, from a method.");
});

it("will import a route module building a Query on a server module's class at module scope, and fail one awaiting it there", async () => {
  const root = project({
    "api/notes.ts": "import { Type } from '@expressive/orm'; export class Note extends Type {}",
    "app/index.tsx": `
      import { Query } from "@expressive/orm";
      import { Note } from "../api/notes";

      class Shown extends Note {}

      export const all = Query(where => where(Note).id);
      export const one = Query(where => id => { where(where(Shown).id).equal(id); });
      export const found = [String(all), typeof one(1).then, await Promise.resolve(Shown) === Shown, JSON.stringify({ Shown })];
      export default () => null;
    `,
    "app/(eager).tsx": `
      import { Query } from "@expressive/orm";
      import { Note } from "../api/notes";

      export const rows = await Query(where => where(Note).id);
      export default () => null;
    `,
  });
  const [page, eager] = await routeModules(root, WEB, { resolve: SOURCES }).load([join(root, "app/index.tsx"), join(root, "app/(eager).tsx")]);

  expect((page as { module: { found: unknown } }).module.found).toEqual(["Query waiting on a class's schema.", "function", true, "{}"]);
  expect(Object.keys((eager as { error: Error }).error)).toEqual([]);
  expect((eager as { error: Error }).error.message).toMatch(/^Note\.\w+ is read at generation.*await a Query on the class, from a method\.$/);
});

it("will import a route module extending a class an api/ index re-exports, loading nothing else it re-exports", async () => {
  const root = project({
    "api/index.ts": "export { Note as Memo } from './notes'; export * from './more'; export * as all from './notes'; export { secret } from '../lib/secret'; export { run, gone } from 'side'; export * from 'side';",
    "node_modules/side/package.json": `{ "name": "side", "type": "module", "exports": "./index.js" }`,
    "node_modules/side/index.js": "throw new Error('loaded');",
    "api/notes.ts": "import { Table } from 'store'; export class Note extends Table {}",
    "api/more.ts": "export class Taken extends Error {}",
    "lib/secret.ts": "throw new Error('loaded');",
    "app/index.tsx": `
      import { Memo, Taken, all } from "../api";

      class Shown extends Memo {}
      class Lost extends Taken {}
      class Other extends all.Note {}

      export default () => <h1>{[Shown.name, Lost.name, Other.name]}</h1>;
    `,
  });
  const [page] = await routeModules(root, WEB, { resolve: SOURCES }).load([join(root, "app/index.tsx")]);

  expect((page as { error?: unknown }).error).toBeUndefined();
});

it("will load a server module with no file behind it empty", async () => {
  const root = project({ "app/index.tsx": "export default () => null;" });

  expect(await stubbed(root, WEB).load({ resolve: async () => null }, join(root, "api/gone.ts"))).toBe("export {};\nexport default undefined;\n");
});
