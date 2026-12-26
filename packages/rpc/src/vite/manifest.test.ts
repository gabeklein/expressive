import { describe, expect, it, vi } from "vitest";

import { serve } from "../remote";
import { route } from "../route";
import type { Signature } from "../call";
import { addressOf, callOf, Calls, groupLines, localsOf, locate, Manifest, type Exposed } from "./manifest";
import type { Leaf, Tree } from "./surface";

const DIR = "/app/api";
const at = (file: string) => locate(DIR, file);

function exposed(file: string, fields: Partial<Exposed> = {}): Exposed {
  return { ...at(file)!, calls: [], signatures: {}, errors: [], ...fields };
}

describe("locate", () => {
  it("will place a module in its folder's layer, an index as the folder itself", () => {
    expect(at("/app/api/todos.ts")).toEqual({ file: "/app/api/todos.ts", pattern: [], module: "todos" });
    expect(at("/app/api/admin/users.tsx")).toEqual({ file: "/app/api/admin/users.tsx", pattern: ["admin"], module: "users" });
    expect(at("/app/api/admin/index.js")).toEqual({ file: "/app/api/admin/index.js", pattern: ["admin"], module: "" });
  });

  it("will not place a module outside the folder, or a file that is not a script", () => {
    expect(at("/app/src/main.ts")).toBeUndefined();
    expect(at("/app/apis/todos.ts")).toBeUndefined();
    expect(at("/app/api/data.json")).toBeUndefined();
  });

  it("will throw for a module under a dynamic folder", () => {
    expect(() => at("/app/api/[id]/todos.ts")).toThrow("api/[id]/todos.ts is under [id] - folders are static path segments.");
  });
});

describe("ids", () => {
  it("will name classes by folder and module, an index's by export alone", () => {
    const manifest = new Manifest();

    expect(manifest.classId(at("/app/api/todos.ts")!, "Payment")).toBe("/#todos:Payment");
    expect(manifest.classId(at("/app/api/admin/users.ts")!, "Banned")).toBe("/admin#users:Banned");
    expect(manifest.classId(at("/app/api/admin/index.ts")!, "Banned")).toBe("/admin#Banned");
  });
});

describe("callOf", () => {
  const stub = (signature?: Signature) => {
    const call = vi.fn();
    const fn = new Function("call", "at", `return ${callOf("x", signature)}`)(call, "/at");
    const sent = (...args: unknown[]) => (fn(...args), call.mock.lastCall);

    return { fn, sent };
  };

  it("will key each argument by name, a rest one as an array, and take one destructured as the body", () => {
    const { sent } = stub(["name", "...tags"]);

    expect(sent("a", "b", "c")).toEqual(["/at", "x", { name: "a", tags: ["b", "c"] }]);
    expect(sent("a")).toEqual(["/at", "x", { name: "a", tags: [] }]);
    expect(stub(null).sent({ id: 1 })).toEqual(["/at", "x", { id: 1 }]);
    expect(stub(null).sent()).toEqual(["/at", "x", undefined]);
    expect(stub(["at", "call"]).sent(1, 2)).toEqual(["/at", "x", { at: 1, call: 2 }]);
    expect(stub(["page="]).sent()).toEqual(["/at", "x", { page: undefined }]);
    expect(stub([]).sent()).toEqual(["/at", "x"]);
    expect(stub().sent()).toEqual(["/at", "x"]);
  });

  it("will match the source's arity", () => {
    const pairs: [Signature, Function][] = [
      [["id"], (id: string) => id],
      [["a", "b"], (a: number, b: number) => a + b],
      [["...ids"], (...ids: string[]) => ids],
      [["page="], (page = 1) => page],
      [["id", "page=", "size"], (id: string, page = 1, size: number) => [id, page, size]],
      [null, ({ id }: { id: string }) => id],
      ["=", ({ id } = { id: "" }) => id],
      [[], () => 0],
    ];

    for (const [signature, source] of pairs) expect(stub(signature).fn.length).toBe(source.length);
  });
});

describe("stub", () => {
  it("will export each call through the shared client, and define each error under its parent", () => {
    const manifest = new Manifest();
    const stub = manifest.stub(exposed("/app/api/todos.ts", {
      calls: ["list", "add"],
      signatures: { list: [], add: ["title"] },
      errors: [
        { name: "Over" },
        { name: "Payment", parent: { id: "http:HttpError" } },
        { name: "Pro", parent: { file: "/app/api/todos.ts", name: "Payment" } },
      ],
    }), at);

    expect(stub).toBe([
      `import { call, define } from "@expressive/rpc";`,
      `const at = "/todos";`,
      `export const list = () => call(at, "list");`,
      `export const add = (a0) => call(at, "add", { "title": a0 });`,
      `export const Over = define("/#todos:Over", "Over");`,
      `export const Payment = define("/#todos:Payment", "Payment", "http:HttpError");`,
      `export const Pro = define("/#todos:Pro", "Pro", "/#todos:Payment");`,
      "",
    ].join("\n"));
  });

  it("will import another module first when a parent is defined there", () => {
    const manifest = new Manifest();
    const stub = manifest.stub(exposed("/app/api/admin/users.ts", {
      errors: [
        { name: "Banned", parent: { file: "/app/api/admin/errors.ts", name: "Denied" } },
        { name: "Locked", parent: { file: "/app/api/admin/errors.ts", name: "Denied" } },
        { name: "Late", parent: { file: "/app/api/errors.ts", name: "Billing" } },
      ],
    }), at);

    expect(stub).toContain(`import "./errors.ts";\nimport "../errors.ts";\nconst at = "/admin/users";`);
    expect(stub).toContain(`define("/admin#users:Banned", "Banned", "/admin#errors:Denied")`);
    expect(stub).toContain(`define("/admin#users:Late", "Late", "/#errors:Billing")`);
  });
});

describe("stub for a host", () => {
  it("will import from the host's runtime, with its own path", () => {
    const stub = new Manifest().stub(exposed("/app/api/todos.ts", { calls: ["list"], signatures: { list: null }, errors: [{ name: "Over" }] }), at, {
      from: "/runtime.ts",
      at: "/api/todos",
    });

    expect(stub).toBe([
      `import { call, define } from "/runtime.ts";`,
      `const at = "/api/todos";`,
      `export const list = (a0) => call(at, "list", a0);`,
      `export const Over = define("/#todos:Over", "Over");`,
      "",
    ].join("\n"));
  });
});

describe("calls", () => {
  const TODOS = exposed("/app/api/todos.ts", { calls: ["list"], signatures: { list: [] }, errors: [{ name: "Over", parent: { id: "http:HttpError" } }] });
  const ROOT = exposed("/app/api/index.ts", { calls: ["ping"], signatures: { ping: [] } });
  const USERS = exposed("/app/api/admin/users.ts", { calls: ["ban"], signatures: { ban: ["id"] } });

  function calls(...modules: Exposed[]) {
    const manifest = new Calls();
    for (const module of modules) manifest.modules.set(module.file, module);
    return manifest;
  }

  it("will address a call by its folders and module, an index by its folder", () => {
    expect(addressOf(TODOS)).toEqual(["todos"]);
    expect(addressOf(ROOT)).toEqual([]);
    expect(addressOf(USERS)).toEqual(["admin", "users"]);
  });

  it("will name an error class as exported", () => {
    expect(calls().classId(TODOS, "Over")).toBe("Over");
  });

  it("will stub a module's calls at its address, its groups after", () => {
    const stub = calls().stub(USERS, at, { at: "/api/admin/users", lines: ["export {};"] });

    expect(stub).toContain(`import { call, define } from "@expressive/rpc";`);
    expect(stub).toContain(`const at = "/api/admin/users";\nexport const ban = (a0) => call(at, "ban", { "id": a0 });\nexport {};\n`);
    expect(calls().stub(ROOT, at)).toContain(`const at = "/";\nexport const ping = () => call(at, "ping");`);
    expect(calls().stub(TODOS, at)).toContain(`export const Over = define("Over", "Over", "http:HttpError");`);
  });

  it("will list each call's signature by its path", () => {
    expect(calls(TODOS, ROOT, USERS).signatures()).toEqual({ "todos/list": [], ping: [], "admin/users/ban": ["id"] });
  });

  it("will throw if a module, folder or call takes a reserved name", () => {
    expect(() => calls().stub(exposed("/app/api/with.ts", { calls: ["a"] }), at)).toThrow(`with.ts: "with" is reserved for the client - name it otherwise.`);
    expect(() => calls().stub(exposed("/app/api/then/index.ts", { calls: ["a"] }), at)).toThrow(`then/index.ts: "then" is reserved`);
    expect(() => calls().stub(exposed("/app/api/a.ts", { calls: ["with"] }), at)).toThrow(`a.ts: "with" is reserved`);
  });

  it("will throw if two modules export an error class by one name", () => {
    const other = exposed("/app/api/admin/users.ts", { errors: [{ name: "Over" }] });

    expect(() => calls(TODOS).stub(other, at)).toThrow("admin/users.ts and todos.ts both export an error class Over - rename one where it is exported.");
    expect(calls(TODOS).stub(TODOS, at)).toContain(`define("Over"`);
  });

  it("will throw if a module and a folder, or a call and a path, take one name", () => {
    const folder = exposed("/app/api/todos/index.ts", { calls: ["x"] });
    const call = exposed("/app/api/index.ts", { calls: ["admin"] });

    expect(() => calls(TODOS, folder).layout(new Map())).toThrow("/todos is both todos/ and todos.ts - rename one.");
    expect(() => calls(folder, TODOS).layout(new Map())).toThrow("/todos is both todos/ and todos.ts - rename one.");
    expect(() => calls(call, USERS).layout(new Map())).toThrow("index.ts: admin() and /admin share a name - rename one.");
  });

  it("will write the tree as a module, a route per gated folder and a group per module", () => {
    const entry = calls(TODOS, ROOT, USERS).source([at("/app/api/index.ts")!, at("/app/api/admin/index.ts")!], "/api");

    expect(entry).toContain(`import { handler, route } from "@expressive/rpc/http";`);
    expect(entry).toContain(`import * as m0 from "/app/api/todos.ts";\nimport * as m1 from "/app/api/index.ts";\nimport * as m2 from "/app/api/admin/users.ts";\nimport * as m3 from "/app/api/admin/index.ts";`);
    expect(entry).toContain(`verify("todos.ts", { calls: {}, classes: { "Over": m0.Over } });\nconst errors = { "Over": m0.Over };`);
    expect(entry).toContain(
      `const api = route(m1.default, {\n  "ping": m1.ping,\n  "todos": {\n    "list": m0.list,\n  },\n  "admin": route(m3.default, {\n    "users": {\n      "ban": m2.ban,\n    },\n  }),\n});`,
    );
    expect(entry).toContain(`export const handle = handler(api, { errors, signatures: {"todos/list":[],"ping":[],"admin/users/ban":["id"]}, base: "/api" });`);
    expect(calls().source([])).toContain(`const api = {};\n\nexport const handle = handler(api, { errors, signatures: {} });`);
  });

  it("will build the same tree from loaded modules, with their error classes", async () => {
    class Over extends Error {}
    const list = async () => [];
    const ban = async () => {};
    const ping = async () => "pong";
    const gate = () => {};
    const modules: Record<string, Record<string, unknown>> = {
      "/app/api/todos.ts": { list, Over },
      "/app/api/index.ts": { ping },
      "/app/api/admin/users.ts": { ban },
    };
    const verify = vi.fn();
    const { tree, errors, signatures } = await calls(TODOS, ROOT, USERS).build(new Map([["admin", async () => gate]]), async file => modules[file], route as never, verify, serve);

    expect(tree).toEqual({ ping, todos: { list }, admin: { users: { ban } } });
    expect(Object.getOwnPropertySymbols(tree.admin)).toHaveLength(1);
    expect(errors).toEqual({ Over });
    expect(signatures).toEqual({ "todos/list": [], ping: [], "admin/users/ban": ["id"] });
    expect(verify).toHaveBeenCalledWith("/app/api/todos.ts", { calls: {}, classes: { Over } });
  });
});

describe("remote classes", () => {
  const calls = (...modules: Exposed[]) => {
    const manifest = new Calls();
    for (const module of modules) manifest.modules.set(module.file, module);
    return manifest;
  };
  const note = { name: "Note", from: "vendor", base: "Type", address: "/api/admin/notes/Note" };
  const NOTES = exposed("/app/api/admin/notes.ts", { remotes: [note, { ...note, name: "Gone", base: "Fault", address: "/api/admin/notes/Gone" }] });

  it("will stub a class as what its package's base makes of it, each base imported once", () => {
    const parent = { file: "/app/api/base.ts", name: "Base" };
    const stub = calls().stub(exposed("/app/api/admin/notes.ts", { remotes: [note, { ...note, name: "Tag" }, { ...note, name: "Late", base: "Fault", parent }] }), at, { at: "/api/admin/notes" });

    expect(stub).toContain(`import { call, define, remote } from "@expressive/rpc";\nimport { Type as r0 } from "vendor";\nimport { Fault as r1 } from "vendor";\nimport "../base.ts";\nconst at = "/api/admin/notes";`);
    expect(stub).toContain(`export const Note = remote(r0, at, "Note", "Note");\nexport const Tag = remote(r0, at, "Tag", "Tag");\nexport const Late = remote(r1, at, "Late", "Late", "Base");`);
  });

  it("will name the stub's own bindings apart from the module's exports", () => {
    const stub = calls().stub(exposed("/app/api/a.ts", {
      calls: ["r0", "remote", "at", "call"],
      signatures: { r0: [], remote: ["id"], at: null, call: "=" },
      errors: [{ name: "define" }],
      remotes: [{ ...note, address: "/a/Note" }],
    }), at);

    expect(stub).toBe([
      `import { call as _call, define as _define, remote as _remote } from "@expressive/rpc";`,
      `import { Type as _r0 } from "vendor";`,
      `const _at = "/a";`,
      `export const r0 = () => _call(_at, "r0");`,
      `export const remote = (a0) => _call(_at, "remote", { "id": a0 });`,
      `export const at = (a0) => _call(_at, "at", a0);`,
      `export const call = (a0 = undefined) => _call(_at, "call", a0);`,
      `export const define = _define("define", "define");`,
      `export const Note = _remote(_r0, _at, "Note", "Note");`,
      "",
    ].join("\n"));
  });

  it("will serve a class with a static serve as a call under its name, and throw one that is an Error", async () => {
    class Note {
      static serve = (body: unknown) => ["noted", body];
    }

    class Gone extends Error {}

    const entry = calls(NOTES).source([], "/api");
    const { tree, errors } = await calls(NOTES).build(new Map(), async () => ({ Note, Gone }), route as never, vi.fn(), serve);

    expect(entry).toContain(`import { install, serve, verify } from "@expressive/rpc/protocol";`);
    expect(entry).toContain(`const held = serve({ "/api/admin/notes/Note": m0.Note, "/api/admin/notes/Gone": m0.Gone });\nconst errors = { ...held.errors };`);
    expect(entry).toContain(`      ...(held.calls["/api/admin/notes/Note"] && { "Note": held.calls["/api/admin/notes/Note"] }),\n      ...(held.calls["/api/admin/notes/Gone"] && { "Gone": held.calls["/api/admin/notes/Gone"] }),\n`);
    expect((tree as any).admin.notes.Note("hi")).toEqual(["noted", "hi"]);
    expect(Object.keys((tree as any).admin.notes)).toEqual(["Note"]);
    expect(errors).toEqual({ Gone });
  });

  it("will throw when a class proves an Error that declares a reply's fields, or shares an error class's name", async () => {
    class Served {
      static serve = () => 1;
    }

    class Fault extends Error {}

    const typed = exposed("/app/api/a.ts", { remotes: [{ ...note, name: "Typed", address: "/a/Typed", reserved: ["type", "detail"] }] });
    const over = exposed("/app/api/b.ts", { remotes: [{ ...note, name: "Over", address: "/b/Over" }] });
    const errors = exposed("/app/api/errors.ts", { errors: [{ name: "Over" }] });
    const build = (modules: Exposed[], cls: unknown) => calls(...modules).build(new Map(), async () => ({ Typed: cls, Over: cls }), route as never, vi.fn(), serve);
    const fields = "a.ts: Typed declares `type` and `detail` - an error reply keeps those for its class and message; name the field otherwise.";
    const twice = "b.ts and errors.ts both export an error class Over - rename one where it is exported.";

    await expect(build([typed], Fault)).rejects.toThrow(fields);
    await expect(build([over, errors], Fault)).rejects.toThrow(twice);
    expect((await build([typed, over], Served)).errors).toEqual({});
    expect((await build([over, errors], Served)).errors).toEqual({ Over: Served });
    expect(calls(typed).source([])).toContain(`const held = serve({ "/a/Typed": m0.Typed });\nif (held.errors["Typed"] === m0.Typed) throw new Error(${JSON.stringify(fields)});\n`);
    expect(calls(over, errors).source([])).toContain(`if (held.errors["Over"] === m0.Over) throw new Error(${JSON.stringify(twice)});\n`);
  });

  it("will throw if a remote class takes a reserved name, or a path's", () => {
    const reserved = exposed("/app/api/a.ts", { remotes: [{ ...note, name: "then", address: "/a/then" }] });
    const root = exposed("/app/api/index.ts", { remotes: [{ ...note, address: "/Note" }] });
    const folder = exposed("/app/api/Note/index.ts", { calls: ["x"] });

    expect(() => calls().stub(reserved, at)).toThrow(`a.ts: "then" is reserved`);
    expect(() => calls(root, folder).layout(new Map())).toThrow("index.ts: Note() and /Note share a name - rename one.");
  });
});

describe("groups", () => {
  it("will add each group as an object and each leaf as an export, from the stubs of the modules defining them", () => {
    const search = { file: "/app/api/claim/search.ts", name: "search" };
    const tree = new Map<string, Tree | Leaf>([
      ["claim", new Map<string, Tree | Leaf>([["search", search], ["create", { file: "/app/api/claim/search.ts", name: "create" }], ["empty", new Map()]])],
      ["attorney", new Map([["search", { file: "/app/api/attorney/search.ts", name: "search" }]])],
      ["findAll", search],
    ]);

    expect(groupLines("/app/api/index.ts", tree)).toEqual([
      `import { search as t0, create as t1 } from "./claim/search.ts";`,
      `import { search as t2 } from "./attorney/search.ts";`,
      `const g0 = { "search": t0, "create": t1, "empty": {} };`,
      `const g1 = { "search": t2 };`,
      `export { g0 as "claim", g1 as "attorney", t0 as "findAll" };`,
    ]);
  });

  it("will name its imports and groups apart from the module's own exports", () => {
    const tree = new Map<string, Tree | Leaf>([["claim", new Map([["search", { file: "/app/api/claim/search.ts", name: "search" }]])]]);
    const local = localsOf({ calls: ["t0", "g0", "_g0"], errors: [] });

    expect(groupLines("/app/api/index.ts", tree, local)).toEqual([
      `import { search as _t0 } from "./claim/search.ts";`,
      `const __g0 = { "search": _t0 };`,
      `export { __g0 as "claim" };`,
    ]);
  });
});
