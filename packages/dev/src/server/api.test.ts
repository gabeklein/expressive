import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { Model } from "@expressive/mvc";
import { Current, Forbidden } from "@expressive/rpc";

import { verifyGate, type Api, type ApiRoute, type Exports } from "./api";
import { compose } from "./compose";
import { install } from "./install";

install();

const route = (path: string[], exports: Exports, kind: ApiRoute["kind"] = "route"): ApiRoute => ({ name: `api/${path.join("/") || "index"}.ts`, path, kind, load: async () => exports });

const serve = (routes: ApiRoute[], prefix = "/api") => {
  const api: Api = { prefix, routes: () => routes };
  const app = compose({}, { api, dev: true });

  return (path: string, init?: RequestInit) => app(new Request(`http://localhost${path}`, init));
};

let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  error.mockRestore();
});

describe("api routes", () => {
  it("will answer a verb on its module's path, a value as JSON and nothing as 204", async () => {
    const fetch = serve([
      route(["hello"], { GET: () => ({ hello: "world" }), DELETE: () => {} }),
      route([], { default: () => {} }, "gate"),
    ]);

    expect(await (await fetch("/api/hello")).json()).toEqual({ hello: "world" });
    expect((await fetch("/api/hello", { method: "DELETE" })).status).toBe(204);
    expect((await fetch("/api")).status).toBe(404);
  });

  it("will read the body and params, decoded after the match", async () => {
    const fetch = serve([
      route(["echo"], { POST: async () => ({ echo: await Current.get().json() }) }),
      route(["photo", ":id"], { GET: () => Current.get().params }),
      route(["files", "*"], { default: () => Current.get().params }),
    ]);

    expect(await (await fetch("/api/echo", { method: "POST", headers: { "content-type": "application/json" }, body: '{"a":1}' })).json()).toEqual({ echo: { a: 1 } });
    expect(await (await fetch("/api/photo/a%20b")).json()).toEqual({ id: "a b" });
    expect(await (await fetch("/api/files/a/b%2Fc")).json()).toEqual({ "*": "a/b/c" });
  });

  it("will hand handlers and gates the params on their path as this, a rest as a list, and a catch-all its own", async () => {
    const seen: unknown[] = [];
    const fetch = serve([
      route(["org", ":id"], { default() { seen.push(this); } }, "gate"),
      route(["org", ":id", "page", ":n"], { GET() { return this; } }),
      { ...route(["org", ":id", "docs", "*"], { GET() { return this; } }), rest: "path" },
      route(["org", ":id", "any"], { default() { return [this, Current.get().params]; } }),
    ]);

    expect(await (await fetch("/api/org/1/page/2")).json()).toEqual({ id: "1", n: "2" });
    expect(await (await fetch("/api/org/1/docs/a/b")).json()).toEqual({ id: "1", path: ["a", "b"] });
    expect(await (await fetch("/api/org/1/docs/a%2Fb/c%20d/%ZZ")).json()).toEqual({ id: "1", path: ["a/b", "c d", "%ZZ"] });
    expect(await (await fetch("/api/org/1/any/x/y")).json()).toEqual([{ id: "1" }, { id: "1", "*": "x/y" }]);
    expect(seen).toEqual([{ id: "1" }, { id: "1" }, { id: "1" }, { id: "1" }]);
  });

  it("will answer HEAD by GET without a body, and list HEAD in Allow beside GET", async () => {
    const GET = vi.fn(() => "body");
    const fetch = serve([route(["item"], { GET, PUT: () => {} }), route(["other"], { POST: () => {} })]);
    const head = await fetch("/api/item", { method: "HEAD" });
    const refused = await fetch("/api/item", { method: "POST" });
    const other = await fetch("/api/other", { method: "HEAD" });

    expect([head.status, await head.text()]).toEqual([200, ""]);
    expect(GET).toHaveBeenCalledTimes(1);
    expect([refused.status, refused.headers.get("allow"), (await refused.json()).message]).toEqual([405, "GET, HEAD, PUT", "/api/item does not answer POST."]);
    expect([other.status, other.headers.get("allow")]).toEqual([405, "POST"]);
  });

  it("will answer every method on a catch-all, through a returned fetch handler too", async () => {
    const legacy = vi.fn(async (request: Request, env: unknown) => Response.json({ method: request.method, path: new URL(request.url).pathname, env }));
    const fetch = serve([route(["any"], { default: () => Current.get().request.method }), route(["legacy", "*"], { default: () => legacy })]);
    const app = compose({}, { api: { prefix: "/api", routes: () => [route(["legacy", "*"], { default: () => legacy })] } });

    expect(await (await fetch("/api/any", { method: "PATCH" })).text()).toBe("PATCH");
    expect(await (await fetch("/api/legacy/users/1", { method: "POST" })).json()).toEqual({ method: "POST", path: "/api/legacy/users/1", env: {} });
    expect(await (await app(new Request("http://localhost/api/legacy/x"), { env: { KEY: "k" } as object })).json()).toMatchObject({ env: { KEY: "k" } });
  });

  it("will answer a static name over a param beside it, under the folder's gate, never as the param", async () => {
    const seen: string[] = [];
    const fetch = serve([
      route(["convoy"], { default: () => void seen.push("gate") }, "gate"),
      route(["convoy"], { GET: () => "list" }),
      route(["convoy", ":id"], { GET: () => `detail ${Current.get().params.id}` }),
      route(["convoy", "maker", ":id"], { GET: () => `maker ${Current.get().params.id}` }),
    ]);

    expect(await Promise.all(["/api/convoy", "/api/convoy/7", "/api/convoy/maker/3"].map(async path => (await fetch(path)).text()))).toEqual(["list", "detail 7", "maker 3"]);
    expect((await fetch("/api/convoy/maker")).status).toBe(404);
    expect(seen).toEqual(["gate", "gate", "gate", "gate"]);
  });

  it("will answer below a module's path by its default, the rest in params, behind a static or deeper route", async () => {
    const fetch = serve([
      route(["files"], { default: () => Current.get().params }),
      route(["files", "list"], { GET: () => "list" }),
      route(["files", "deep", ":id"], { GET: () => "deep" }),
      route(["files", "deep", "box"], { default: () => {} }, "gate"),
      route(["files", "deep", "box", "x"], { POST: () => "x" }),
      route(["photo", ":id"], { GET: () => "photo" }),
    ]);

    expect(await (await fetch("/api/files")).json()).toEqual({});
    expect(await (await fetch("/api/files/a/b%2Fc", { method: "PUT" })).json()).toEqual({ "*": "a/b/c" });
    expect(await (await fetch("/api/files/a//b")).json()).toEqual({ "*": "a//b" });
    expect(await (await fetch("/api/files/list")).text()).toBe("list");
    expect(await (await fetch("/api/files/deep/7")).text()).toBe("deep");
    expect(await (await fetch("/api/files/deep/7/more")).json()).toEqual({ "*": "deep/7/more" });
    expect(await (await fetch("/api/files/deep")).json()).toEqual({ "*": "deep" });
    expect(await (await fetch("/api/files/deep/box/y")).json()).toEqual({ "*": "deep/box/y" });
    expect((await fetch("/api/files/")).status).toBe(404);
    expect((await fetch("/api/photo/7/more")).status).toBe(404);
  });

  it("will answer a JSON 404 for a path no module serves, an empty segment and a folder index with only a gate", async () => {
    const fetch = serve([route(["admin"], { default: () => {} }, "gate"), route(["hello"], { GET: () => "hi" })]);

    for (const path of ["/api/nope", "/api//hello", "/api/hello/", "/api/admin", "/api"]) {
      const reply = await fetch(path);

      expect([path, reply.status, (await reply.json()).message]).toEqual([path, 404, `No route in api/ serves ${path} - paths under /api belong to api/.`]);
    }
  });

  it("will keep a segment with a malformed escape as written, as app/ does", async () => {
    const reply = await serve([route([":id"], { GET() { return this; } })])("/api/%E0%A4%A");

    expect(await reply.json()).toEqual({ id: "%E0%A4%A" });
  });

  it("will match case-sensitively, fixed before a param before the rest, without backtracking", async () => {
    const fetch = serve([
      route(["admin"], { default: () => {} }, "gate"),
      route(["admin", "list"], { GET: () => "list" }),
      route([":org"], { GET: () => "org" }),
      route([":org", "users"], { GET: () => "users" }),
      route(["*"], { default: () => "rest" }),
    ]);

    expect(await (await fetch("/api/admin/list")).text()).toBe("list");
    expect((await fetch("/api/admin/users")).status).toBe(404);
    expect(await (await fetch("/api/Admin/users")).text()).toBe("users");
    expect(await (await fetch("/api/acme")).text()).toBe("org");
    expect((await fetch("/api/acme/x")).status).toBe(404);
  });

  it("will serve under another prefix, and only below it", async () => {
    const fetch = serve([route(["hello"], { GET: () => "hi" })], "/base/api");

    expect(await (await fetch("/base/api/hello")).text()).toBe("hi");
    expect((await fetch("/base/apiary")).status).toBe(404);
    expect(await (await fetch("/base/apiary")).text()).toBe("Not found.");
  });

  describe("gates", () => {
    it("will run each folder's gate outermost first, with its folder's params, on matched and unmatched paths", async () => {
      const seen: unknown[] = [];
      const gate = (name: string) => () => void seen.push([name, Current.get().params]);
      const fetch = serve([
        route([], { default: gate("root") }, "gate"),
        route([":org"], { default: gate("org") }, "gate"),
        route([":org", "me"], { GET: () => Current.get().params }),
      ]);

      expect(await (await fetch("/api/acme/me")).json()).toEqual({ org: "acme" });
      expect((await fetch("/api/acme/nope")).status).toBe(404);
      expect(seen).toEqual([["root", {}], ["org", { org: "acme" }], ["root", {}], ["org", { org: "acme" }]]);
    });

    it("will refuse a route that exists and one that doesn't alike", async () => {
      const fetch = serve([route(["dev"], { default: () => { throw new Forbidden("Dev only."); } }, "gate"), route(["dev", "mail"], { GET: () => "mail" })]);

      for (const path of ["/api/dev/mail", "/api/dev/nope"]) {
        const reply = await fetch(path);
        expect([reply.status, await reply.json()]).toEqual([403, { message: "Dev only." }]);
      }
    });

    it("will keep a gate's Models in context below it until the request ends", async () => {
      class Session extends Model {
        user = "";

        async new() {
          const user = Current.get().request.headers.get("x-user");
          if (!user) throw new Forbidden("Sign in.");
          this.user = user;
        }
      }

      let session: Session | undefined;
      const fetch = serve([route(["account"], { default: () => void (session = Session.new()) }, "gate"), route(["account", "me"], { GET: () => Session.get().user })]);
      const me = await fetch("/api/account/me", { headers: { "x-user": "ada" } });

      expect(await me.text()).toBe("ada");
      expect(session!.get(null)).toBe(true);
      expect((await fetch("/api/account/me")).status).toBe(403);
    });

    it("will let a gate wrap what is below it with next", async () => {
      const fetch = serve([
        route([], { async default() {
          const reply = await Current.get().next();
          reply.headers.set("x-status", String(reply.status));
          return reply;
        } }, "gate"),
        route(["hello"], { GET: () => "hi" }),
      ]);
      const reply = await fetch("/api/hello");

      expect([await reply.text(), reply.headers.get("x-status")]).toEqual(["hi", "200"]);
      expect((await fetch("/api/nope")).headers.get("x-status")).toBe("404");
    });
  });

  it("will answer a 500 for a module that fails to load", async () => {
    const reply = await serve([{ ...route(["hello"], {}), load: async () => { throw new Error("syntax"); } }])("/api/hello");

    expect([reply.status, (await reply.json()).message]).toEqual([500, "syntax"]);
  });

  it("will show a route's or gate's thrown message in dev, but not in a build", async () => {
    const routes = [
      route(["broken"], { GET: () => { throw new Error("no session"); } }),
      route(["gated"], { default: () => { throw new Error("gate down"); } }, "gate"),
      route(["gated", "me"], { GET: () => "me" }),
    ];
    const built = compose({}, { api: { prefix: "/api", routes: () => routes } });

    expect(await (await serve(routes)("/api/broken")).json()).toEqual({ message: "no session" });
    expect(await (await serve(routes)("/api/gated/me")).json()).toEqual({ message: "gate down" });
    expect(await (await built(new Request("http://localhost/api/broken"))).json()).toEqual({ message: "Internal error." });
    expect(error).toHaveBeenCalledTimes(3);
  });

  it("will match a fixed name against the decoded segment, so an escape cannot skip its gate", async () => {
    const fetch = serve([
      route(["admin"], { default: () => { throw new Forbidden("Admins only."); } }, "gate"),
      route(["admin", "me"], { GET: () => "admin" }),
      route([":tenant", "me"], { GET: () => "tenant" }),
      route(["café"], { GET: () => "café" }),
      route(["a b"], { GET: () => "a b" }),
    ]);

    expect((await fetch("/api/%61dmin/me")).status).toBe(403);
    expect(await (await fetch("/api/caf%C3%A9")).text()).toBe("café");
    expect(await (await fetch("/api/a%20b")).text()).toBe("a b");
  });

  it("will keep empty segments inside the rest of a path, but not as its first", async () => {
    const fetch = serve([route(["files", "*"], { default: () => Current.get().params })]);

    expect(await (await fetch("/api/files/a//b/")).json()).toEqual({ "*": "a//b/" });
    expect((await fetch("/api/files//a")).status).toBe(404);
  });

  it("will answer HEAD without a body on a 404, a load failure and a gate's refusal", async () => {
    const fetch = serve([
      route(["dev"], { default: () => { throw new Forbidden("Dev only."); } }, "gate"),
      route(["dev", "mail"], { GET: () => "mail" }),
      { ...route(["broken"], {}), load: async () => { throw new Error("syntax"); } },
    ]);

    for (const [path, status] of [["/api/nope", 404], ["/api/%E0%A4%A", 404], ["/api/broken", 500], ["/api/dev/mail", 403], ["/api/dev/nope", 403]] as const) {
      const reply = await fetch(path, { method: "HEAD" });
      expect([path, reply.status, await reply.text()]).toEqual([path, status, ""]);
    }
  });

  it("will answer a route on its folder's path, under the folder's gate, never by the gate", async () => {
    const seen: string[] = [];
    const fetch = serve([route(["account"], { default: () => void seen.push("gate"), GET: () => "gate" }, "gate"), route(["account"], { GET: () => "own" })]);

    expect(await (await fetch("/api/account")).text()).toBe("own");
    expect(seen).toEqual(["gate"]);
  });

  it("will dispatch only a known verb, so a method named default never runs a gate as the route", async () => {
    const gate = vi.fn();
    const fetch = serve([route(["account"], { default: gate }, "gate"), route(["account"], { GET: () => "own" })]);
    const reply = await fetch("/api/account", { method: "default" });

    expect([reply.status, reply.headers.get("allow")]).toEqual([405, "GET, HEAD"]);
    expect(gate).toHaveBeenCalledTimes(1);
  });
});

describe("api calls", () => {
  const callable = (path: string[], exports: Exports, calls: Record<string, string[] | null>, classes: Record<string, string> = {}, remotes: Record<string, string> = {}): ApiRoute => ({ ...route(path, exports, "call"), calls, classes, remotes });

  const call = (body?: unknown, headers: Record<string, string> = {}) => ({
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  class Taken extends Error {
    status = 409;
  }

  it("will answer a call at its module's path and name, keyed by parameter name or by position, and verbs at the module's own path", async () => {
    const fetch = serve([
      route(["account"], { POST: () => "verb", GET: () => "get" }),
      callable(["account"], { async rename(name: string, suffix = "!") { return `${name}${suffix}`; } }, { rename: ["name", "suffix"] }),
    ]);

    expect(await (await fetch("/api/account/rename", call({ name: "ada" }))).json()).toBe("ada!");
    expect(await (await fetch("/api/account/rename", call(["ada", "?"]))).json()).toBe("ada?");
    expect(await (await fetch("/api/account", call([]))).text()).toBe("verb");
    expect((await fetch("/api/account/nope", call([]))).status).toBe(404);
  });

  it("will answer a call URL itself, refusing what is not a JSON POST from this site", async () => {
    const fetch = serve([callable(["account"], { async rename() { return 1; }, default: () => "fallback" }, { rename: [] })]);
    const get = await fetch("/api/account/rename");
    const text = await fetch("/api/account/rename", { method: "POST", headers: { "content-type": "text/plain" }, body: "[]" });
    const bare = await fetch("/api/account/rename", { method: "POST" });
    const cross = await fetch("/api/account/rename", call(undefined, { "sec-fetch-site": "cross-site" }));

    expect([get.status, get.headers.get("allow"), get.headers.get("content-type")]).toEqual([405, "POST", "application/problem+json"]);
    expect([text.status, bare.status, cross.status]).toEqual([415, 415, 403]);
    expect([(await fetch("/api/account/rename", call(undefined, { "sec-fetch-site": "same-site" }))).status]).toEqual([200]);
  });

  it("will refuse a HEAD to a call URL with no body", async () => {
    const fetch = serve([callable(["account"], { async rename() { return 1; } }, { rename: [] })]);
    const head = await fetch("/api/account/rename", { method: "HEAD" });

    expect([head.status, head.headers.get("allow"), await head.text()]).toEqual([405, "POST", ""]);
  });

  it("will take a call URL before a sibling folder's Params or a catch-all default above it", async () => {
    const fetch = serve([
      route(["room", ":id"], { GET: () => "room", POST: () => "room" }),
      callable(["room"], { async enter() { return "entered"; } }, { enter: [] }),
      route(["files"], { default: () => "caught" }),
      callable(["files", "share"], { async send() { return "sent"; } }, { send: [] }),
    ]);

    expect(await (await fetch("/api/room/enter", call())).json()).toBe("entered");
    expect((await fetch("/api/room/enter")).status).toBe(405);
    expect(await (await fetch("/api/room/7")).text()).toBe("room");
    expect(await (await fetch("/api/files/share/send", call())).json()).toBe("sent");
    expect(await (await fetch("/api/files/share/other", call())).text()).toBe("caught");
  });

  it("will refuse a verb other than GET, HEAD or OPTIONS from another site", async () => {
    const fetch = serve([route(["hook"], { GET: () => "read", POST: () => "write" })]);
    const cross = { "sec-fetch-site": "cross-site" };
    const refused = await fetch("/api/hook", { method: "POST", headers: cross });

    expect(await (await fetch("/api/hook", { headers: cross })).text()).toBe("read");
    expect([refused.status, await refused.json()]).toEqual([403, { message: "POST /api/hook is refused from another site." }]);
    expect(await (await fetch("/api/hook", { method: "POST" })).text()).toBe("write");
  });

  it("will run the folder gates before a call, keeping their Models in context, and let a gate wrap it with next", async () => {
    class Session extends Model {
      user = "";

      async new() {
        const user = Current.get().request.headers.get("x-user");
        if (!user) throw new Forbidden("Sign in.");
        this.user = user;
      }
    }

    const fetch = serve([
      route([], { async default() {
        const reply = await Current.get().next();
        reply.headers.set("x-wrapped", String(reply.status));
        return reply;
      } }, "gate"),
      route(["account"], { default: () => void Session.new() }, "gate"),
      callable(["account", "me"], { async who() { return Session.get().user; } }, { who: [] }),
    ]);
    const signed = await fetch("/api/account/me/who", call(undefined, { "x-user": "ada" }));
    const refused = await fetch("/api/account/me/who", call());

    expect([await signed.json(), signed.headers.get("x-wrapped")]).toEqual(["ada", "200"]);
    expect([refused.status, await refused.json(), refused.headers.get("x-wrapped")]).toEqual([403, expect.objectContaining({ detail: "Sign in." }), "403"]);
  });

  it("will answer a route and the calls on its path, never the calls' module as a route, both under the folder's gate", async () => {
    const seen: string[] = [];
    const fetch = serve([
      route(["account"], { default: () => void seen.push("gate") }, "gate"),
      route(["account"], { GET: () => "verb" }),
      callable(["account"], { async rename(name: string) { return `${name}!`; }, GET: () => "calls" }, { rename: ["name"] }),
      callable(["shelf"], { async list() { return []; }, default: () => "calls" }, { list: [] }),
    ]);

    expect((await fetch("/api/shelf")).status).toBe(404);

    expect(await (await fetch("/api/account/rename", call({ name: "ada" }))).json()).toBe("ada!");
    expect(await (await fetch("/api/account")).text()).toBe("verb");
    expect(seen).toEqual(["gate", "gate"]);
  });

  it("will keep a call's error class on its reply, and answer a failure to load as a call's 500", async () => {
    const fetch = serve([callable(["shop"], { async buy() { throw new Taken("Sold out."); }, Taken }, { buy: [] }, { "/api/shop#Taken": "Taken" })]);
    let loads = 0;
    const broken = compose({}, { api: { prefix: "/api", routes: () => { if (loads++) throw new Error("misnamed"); return [callable(["shop"], {}, { buy: [] })]; } }, dev: true });
    const taken = await fetch("/api/shop/buy", call());
    const failed = await broken(new Request("http://localhost/api/shop/buy", call()));

    expect([taken.status, await taken.json()]).toEqual([409, { type: "/api/shop#Taken", detail: "Sold out.", status: 409 }]);
    expect([failed.status, (await failed.json()).detail]).toEqual([500, "misnamed"]);
  });

  it("will match a call's route by its decoded path, under a gate whose folder needs encoding too", async () => {
    const seen: string[] = [];
    const fetch = serve([
      route(["café"], { default: () => void seen.push("gate") }, "gate"),
      callable(["café", "my notes"], { async list() { return "notes"; } }, { list: [] }),
      callable(["(x)"], { async x() { return "x"; } }, { x: [] }),
    ]);

    expect(await (await fetch("/api/caf%C3%A9/my%20notes/list", call())).json()).toBe("notes");
    expect(await (await fetch("/api/(x)/x", call())).json()).toBe("x");
    expect((await fetch("/api/caf%C3%A9/%E0%A4%A/list", call())).status).toBe(404);
    expect(seen).toEqual(["gate", "gate"]);
  });

  it("will answer a call under another prefix, and none for a route with only error classes", async () => {
    const fetch = serve([callable(["shop"], { async buy() { return 1; } }, { buy: [] }), { ...route(["plain"], { POST: () => "verb", Taken }), classes: { Taken: "Taken" } }], "/base/api");

    expect(await (await fetch("/base/api/shop/buy", call())).json()).toBe(1);
    expect((await fetch("/base/api/plain/buy", call())).status).toBe(404);
    expect((await fetch("/base/api", call())).status).toBe(404);
  });

  it("will answer a call that is a class through its static server, called on the class beside the module's functions, under the folder's gate", async () => {
    class Table {
      static rows: string[] = [];

      static made = 0;

      static server(this: typeof Table) {
        Table.made++;

        return (body: { add?: string }) => {
          if (body.add) this.rows.push(body.add);

          return [this.name, ...this.rows];
        };
      }
    }

    class Book extends Table {
      static rows: string[] = [];
    }

    class Bare {}

    class Broken {
      static server() {
        throw new Error("No table.");
      }
    }

    const shut = { shut: false };
    const fetch = serve([
      route(["shop"], { default: () => { if (shut.shut) throw new Forbidden("Shut."); return true; } }, "gate"),
      callable(["shop", "books"], { Book, Bare, Broken, async count() { return Book.rows.length; } }, { count: [] }, {}, { book: "Book", bare: "Bare", broken: "Broken" }),
      callable(["shop", ":id", "bare"], { Bare }, {}, {}, { bare: "Bare" }),
    ]);

    expect(await (await fetch("/api/shop/books/book", call([{ add: "Dune" }]))).json()).toEqual(["Book", "Dune"]);
    expect(await (await fetch("/api/shop/books/book", call({ body: {} }))).json()).toEqual(["Book", "Dune"]);
    expect(await (await fetch("/api/shop/books/count", call())).json()).toBe(1);
    expect(Table.rows).toEqual([]);
    expect(Table.made).toBe(1);

    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    onTestFinished(() => logged.mockRestore());
    expect((await fetch("/api/shop/books/bare", call([{}]))).status).toBe(500);
    expect(logged.mock.calls).toEqual([[expect.objectContaining({ message: expect.stringContaining("/api/shop/books/bare: Bare has no static server()") })]]);

    const bare = await fetch("/api/shop/7/bare/bare", call([{}]));

    expect([bare.status, (await bare.json()).detail]).toEqual([500, "/api/shop/:id/bare/bare: Bare has no static server() - the package its base is from must define one to answer its rpc-runtime."]);

    const broken = await fetch("/api/shop/books/broken", call([{}]));

    expect([broken.status, (await broken.json()).detail]).toEqual([500, "/api/shop/books/broken: Broken's static server() threw - No table."]);

    shut.shut = true;

    const refused = await fetch("/api/shop/books/book", call([{ add: "Emma" }]));

    expect([refused.status, (await refused.json()).detail, Book.rows]).toEqual([403, "Shut.", ["Dune"]]);
  });

  describe("gates of a class", () => {
    const seen = new Map<string, string[]>();
    const Table = () => class {
      static server({ address, gates }: { address: string; gates: string[] }) {
        seen.set(address, gates);

        return () => Object.fromEntries(seen);
      }
    };
    const table = (path: string[], load?: ApiRoute["load"]): ApiRoute => ({ ...callable(path, { T: Table() }, {}, {}, { t: "T" }), ...(load && { load }) });
    const gate = (path: string[]) => route(path, { default: () => true }, "gate");

    beforeEach(() => seen.clear());

    it("will list the folders on its path with a gate or a param, for every class before the first is called", async () => {
      const inApi = [gate([]), gate(["admin"]), gate(["admin", "staff"]), gate(["other"]), table(["notes"]), table(["admin", "staff"]), table(["admin", "log"]), callable(["plain"], {}, { add: [] })];
      const inApp = [gate(["org", ":id"]), gate(["org", ":id", "report"]), table(["org", ":id", "report"]), table(["org", ":id", "open"]), table(["home"]), table(["team", ":key"])];
      const api: Api = { prefix: "/api", routes: () => inApi };
      const server: Api = { prefix: "", routes: () => inApp };
      const app = compose({}, { api, server, dev: true });
      const all = {
        "/api/notes/t": ["/api"],
        "/api/admin/staff/t": ["/api", "/api/admin", "/api/admin/staff"],
        "/api/admin/log/t": ["/api", "/api/admin"],
        "/org/:id/report/t": ["/org/:id", "/org/:id/report"],
        "/org/:id/open/t": ["/org/:id"],
        "/home/t": [],
        "/team/:key/t": ["/team/:key"],
      };

      expect(await (await app(new Request("http://localhost/api/notes/t", call([{}])))).json()).toEqual(all);
      seen.clear();
      expect(await (await app(new Request("http://localhost/home/t", call([{}])))).json()).toEqual({});
    });

    it("will list the root of `_` modules as /", async () => {
      const app = compose({}, { server: { prefix: "", routes: () => [gate([]), table(["home"])] } });

      expect(await (await app(new Request("http://localhost/home/t", call([{}])))).json()).toEqual({ "/home/t": ["/"] });
    });

    it("will answer a class beside a module or a folder that can't load", async () => {
      const api: Api = { prefix: "/api", routes: () => [table(["notes"]), table(["broken"], async () => { throw new Error("Broken."); })] };
      const app = compose({}, { api, server: { prefix: "", routes: async () => { throw new Error("No table."); } } });

      expect(await (await app(new Request("http://localhost/api/notes/t", call([{}])))).json()).toEqual({ "/api/notes/t": [] });
    });

    it("will shut a class out of the others in dev once its module or its folder can't load, until it does again", async () => {
      let broken = false;
      let gone = false;
      const T = Table();
      const load = async () => {
        if (broken) throw new Error("Broken.");
        return { T };
      };
      const api: Api = { prefix: "/api", last: new Map(), routes: () => [table(["notes"]), table(["staff"], load), ...(broken ? [gate(["staff"])] : [])] };
      const server: Api = { prefix: "", last: new Map(), routes: async () => { if (gone) throw new Error("No table."); return [table(["home"], async () => ({ T: Home }))]; } };
      const Home = Table();
      const app = compose({}, { api, server, dev: true });
      const lists = async () => (await app(new Request("http://localhost/api/notes/t", call([{}])))).json();
      const open = { "/api/notes/t": [], "/api/staff/t": [], "/home/t": [] };

      expect(await lists()).toEqual(open);
      broken = true;
      expect(await lists()).toEqual({ ...open, "/api/staff/t": [""] });
      gone = true;
      expect(await lists()).toEqual({ ...open, "/api/staff/t": [""], "/home/t": [""] });
      broken = gone = false;
      expect(await lists()).toEqual(open);
    });

    it("will set up a class at its own address when handle throws before it is called", async () => {
      const api: Api = { prefix: "/api", routes: () => [table(["notes"])] };
      const app = compose({ handle: () => { throw new Forbidden("Held."); } }, { api });

      expect((await app(new Request("http://localhost/api/notes/t", call([{}])))).status).toBe(403);
      expect([...seen.keys()]).toEqual(["/api/notes/t"]);
    });
  });
});

describe("verifyGate", () => {
  it("will throw on a default that is no function", () => {
    expect(() => verifyGate("app/_index.ts", { default: 1 })).toThrow("app/_index.ts: its default is number, but a `_` module's default is its gate - a function: export default () => { Session.new() }");
    expect(() => verifyGate("app/_index.ts", { default: () => {}, save: async () => {} })).not.toThrow();
    expect(() => verifyGate("app/_index.ts", {})).not.toThrow();
  });
});
