import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { matchPattern } from "@expressive/url";
import { Current, HttpError, NotFound, Redirect } from "@expressive/rpc";

import { compose, refuse, routed } from "./compose";
import type { HandleArgs } from "../settings";
import { install } from "./install";

install();

class Taken extends HttpError {
  status = 409;
}

const calls = {
  async add(a: number, b: number) {
    if (!b) throw new Taken("zero");
    return a + b;
  },
  async where() {
    return [store.getStore() ?? null, Current.get().url.pathname, Current.get().env];
  },
  async later() {
    Current.get().ctx.waitUntil(Promise.resolve());
  },
};

const store = new AsyncLocalStorage<string>();
const routes = [{ name: "api/tally.ts", path: ["tally"], kind: "call" as const, calls: { add: ["a", "b"], where: [], later: [] }, classes: { Taken: "Taken" }, load: () => ({ ...calls, Taken }) }];
const api = { prefix: "/api", routes: () => routes };

const call = (name: string, args: unknown[], headers: Record<string, string> = {}) =>
  new Request(`http://localhost/api/tally/${name}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(args) });

const page = (path = "/", init?: RequestInit) => new Request(`http://localhost${path}`, init);

const assets = { fetch: async (request: Request) => new Response(`page ${new URL(request.url).pathname}`, { headers: { "content-type": "text/html" } }) };

let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  error.mockRestore();
});

describe("compose", () => {
  it("will answer calls, then pages through assets, else 404", async () => {
    const app = compose({}, { api });

    expect(await (await app(call("add", [2, 3]))).json()).toEqual(5);
    expect(await (await app(page("/about"), { assets })).text()).toBe("page /about");
    expect((await app(page("/about"))).status).toBe(404);
    expect((await compose()(call("add", [1, 2]))).status).toBe(404);
  });

  it("will answer a POST to a _ module's path as a call, after api/ and before pages, its gates outermost first", async () => {
    const order: string[] = [];
    const save = async (name: string) => [...order.splice(0), name];
    const app = compose({}, { api, server: { prefix: "", routes: () => [
      { name: "app/_index.ts", path: [], kind: "gate", load: () => ({ default: () => void order.push("root") }) },
      { name: "app/(admin)/_report.ts", path: ["admin", "report"], kind: "gate", load: () => ({ default: () => void order.push("report") }) },
      { name: "app/(admin)/_report.ts", path: ["admin", "report"], kind: "call", calls: { save: ["name"] }, load: () => ({ save }) },
    ] } });
    const post = (path: string, method = "POST") => app(new Request(`http://localhost${path}`, { method, headers: { "content-type": "application/json" }, body: method === "GET" ? undefined : '{"name":"a"}' }), { assets });

    expect(await (await post("/admin/report/save")).json()).toEqual(["root", "report", "a"]);
    expect(await (await post("/admin/report/save", "GET")).text()).toBe("page /admin/report/save");
    expect(await (await post("/admin/report/save", "PUT")).text()).toBe("page /admin/report/save");
    expect(await (await post("/admin/report/nope")).text()).toBe("page /admin/report/nope");
    expect(await (await app(call("add", [2, 3]))).json()).toEqual(5);
  });

  it("will answer a _ call handle refused as a call", async () => {
    const handle = () => { throw new Taken("held"); };
    const server = { prefix: "", routes: () => [{ name: "app/_index.ts", path: [], kind: "call" as const, calls: { add: ["a", "b"] }, load: () => calls }] };
    const app = compose({ handle }, { api, server });
    const called = await app(new Request("http://localhost/add", { method: "POST", headers: { "content-type": "application/json" }, body: "[1, 1]" }));
    const page = await app(new Request("http://localhost/add"));

    expect([called.status, called.headers.get("content-type")]).toEqual([409, "application/problem+json"]);
    expect([page.status, await page.json()]).toEqual([409, { message: "held" }]);
  });

  it("will bind env and ctx for the request's scope", async () => {
    const waitUntil = vi.fn();
    const app = compose({}, { api });
    const reply = await app(call("where", []), { env: { NAME: "prod" } as object, ctx: { waitUntil } });

    expect(await reply.json()).toEqual([null, "/api/tally/where", { NAME: "prod" }]);
    await app(call("later", []), { ctx: { waitUntil } });
    expect(waitUntil).toHaveBeenCalled();
  });

  it("will reply a call's thrown class with its status, and a throw in assets as a logged 500", async () => {
    const app = compose({}, { api });
    const taken = await app(call("add", [1, 0]));
    const broken = await app(page(), { assets: { fetch: async () => { throw new Error("disk"); } } });

    expect([taken.status, (await taken.json()).detail]).toEqual([409, "zero"]);
    expect([broken.status, await broken.json()]).toEqual([500, { message: "Internal error." }]);
    expect(error).toHaveBeenCalledWith(new Error("disk"));
  });

  it("will throw on creation for a setting it does not read, but not for index.dev.ts's env", () => {
    expect(() => compose({ fetch: () => {} } as object)).toThrow("`fetch` and `around` became `handle`.");
    expect(() => compose({ env: () => ({}) })).not.toThrow();
  });
});

describe("pages", () => {
  const html = { accept: "text/html" };
  const pages = { patterns: ["/", "/blog/:slug"] };
  const host = (files: Record<string, () => Response>) => {
    const seen: string[] = [];
    const fetch = async (request: Request) => {
      const { pathname } = new URL(request.url);
      const conditional = ["if-none-match", "range"].filter(name => request.headers.has(name)).join(",");
      seen.push(`${request.method} ${pathname} ${conditional}`.trim());
      return files[pathname]?.() ?? new Response("missing", { status: 404 });
    };
    return { seen, fetch };
  };
  const text = async (reply: Response) => `${reply.status} ${await reply.text()}`;

  it("will answer a page route with the shell as 200, and an unmatched navigation as 404", async () => {
    const assets = host({ "/200.html": () => new Response("shell"), "/app.js": () => new Response("js") });
    const app = compose({}, { pages });
    const unknown = await app(page("/nope", { headers: html }), { assets });

    expect(await text(await app(page("/app.js"), { assets }))).toBe("200 js");
    expect(await text(await app(page("/blog/a", { headers: { "if-none-match": "x", range: "bytes=0-1" } }), { assets }))).toBe("200 shell");
    expect([await text(unknown), unknown.headers.get("vary")]).toEqual(["404 shell", "accept"]);
    expect((await app(page("/blog/a", { method: "HEAD" }), { assets })).status).toBe(200);
    expect(assets.seen).toEqual(["GET /nope", "GET /200.html", "GET /app.js", "GET /blog/a if-none-match,range", "GET /200.html", "HEAD /blog/a", "HEAD /200.html"]);
  });

  it("will answer a path only a rest page takes with the shell for a navigation, else the bare 404", async () => {
    const assets = host({ "/200.html": () => new Response("shell") });
    const app = compose({}, { pages: { patterns: ["/*", "/about"] } });
    const legacy = await app(page("/old/post", { headers: html }), { assets });
    const file = await app(page("/robots.txt"), { assets });

    expect([await text(legacy), legacy.headers.get("vary")]).toEqual(["200 shell", "accept"]);
    expect([await text(file), file.headers.get("vary")]).toEqual(["404 missing", "accept"]);
    expect(await text(await app(page("/about"), { assets }))).toBe("200 shell");
  });

  it("will answer anything else with the bare 404, and other methods without assets", async () => {
    const assets = host({ "/200.html": () => new Response("shell") });
    const app = compose({}, { pages: { ...pages, assetsDir: "static" } });
    const other = await app(page("/nope"), { assets });

    expect([await text(other), other.headers.get("vary")]).toEqual(["404 missing", "accept"]);
    expect(await text(await app(page("/static/gone.js", { headers: html }), { assets }))).toBe("404 missing");
    expect(await text(await app(page("/200.html", { method: "POST", headers: html }), { assets }))).toBe("404 Not found.");
    expect(await text(await app(page("/blog/a"), { assets: host({}) }))).toBe("404 missing");
  });

  it("will not serve a page to any path without an app", async () => {
    const app = compose({}, { pages: { patterns: false } });
    const assets = { fetch: async (request: Request) => (new URL(request.url).pathname === "/index.html" ? new Response("landing") : new Response("Not found", { status: 404 })) };
    const reply = await app(new Request("http://x/nope", { headers: { accept: "text/html" } }), { assets });

    expect(reply.status).toBe(404);
    expect(await reply.text()).toBe("Not found");
  });

  it("will serve the shell to every navigation, and only to one, without patterns", async () => {
    const assets = host({ "/200.html": () => new Response("shell") });
    const app = compose({}, { pages: {} });

    expect(await text(await app(page("/deep/link", { headers: html }), { assets }))).toBe("200 shell");
    expect(await text(await app(page("/favicon.ico"), { assets }))).toBe("404 missing");
  });

  it("will fall back to index.html, following one same-origin redirect", async () => {
    const assets = host({
      "/index.html": () => new Response(null, { status: 307, headers: { location: "/" } }),
      "/": () => new Response("home"),
    });
    const twice = host({
      "/200.html": () => new Response(null, { status: 307, headers: { location: "/200" } }),
      "/200": () => new Response(null, { status: 307, headers: { location: "/shell" } }),
      "/shell": () => new Response("shell"),
    });
    const away = host({ "/200.html": () => new Response(null, { status: 307, headers: { location: "http://elsewhere/200" } }) });
    const app = compose({}, { pages });

    expect(await text(await app(page("/blog/a"), { assets }))).toBe("200 home");
    expect(assets.seen).toEqual(["GET /blog/a", "GET /200.html", "GET /index.html", "GET /"]);
    expect(await text(await app(page("/blog/a"), { assets: twice }))).toBe("404 missing");
    expect(twice.seen).toEqual(["GET /blog/a", "GET /200.html", "GET /200", "GET /index.html"]);
    expect(await text(await app(page("/blog/a"), { assets: away }))).toBe("404 missing");
  });
});

describe("routed", () => {
  const patterns = ["/", "/blog/:slug", "/docs/*", "/a/:b/c", "/*"];
  const paths = ["/", "", "//", "/blog/a", "/Blog/A/", "/blog//a", "/blog", "/blog/a/b", "/blog/a%20b", "/docs", "/docs/", "/docs/a/b", "/DOCS/x", "/doc", "/a/x/c", "/a//c", "/a/x/C/", "/x/y"];

  it("will match a page route as the router does", () => {
    for (const pattern of patterns)
      for (const path of paths)
        expect([pattern, path, routed([pattern], path)]).toEqual([pattern, path, matchPattern(pattern, path) !== null]);
  });

  it("will match a number param only on a number", () => {
    expect(["/issue/7", "/issue/-1.5", "/issue/seven", "/issue/"].map(path => routed(["/issue/:#n"], path))).toEqual([true, true, false, false]);
  });

  it("will never match a param to a static name beside it", () => {
    const patterns = ["/convoy", "/convoy/:id", "/convoy/new", "/convoy/maker/:id", "/feed/:#page/:tab", "/feed/archive"];
    const paths = ["/convoy/7", "/convoy/new", "/convoy/maker/3", "/convoy/maker", "/convoy/MAKER/", "/feed/2/archive", "/feed/archive/x"];

    expect(paths.map(path => routed(patterns, path))).toEqual([true, true, true, false, false, true, false]);
  });

  it("will leave a rest what no fixed pattern fits, the deepest first", () => {
    const patterns = ["/*", "/convoy/:id", "/convoy/maker/:id", "/issue/:#n", "/shop", "/docs/*", "/help/:#n/*"];
    const paths = ["/", "/x/y", "/convoy/7", "/convoy/maker", "/issue/x", "/shop", "/docs", "/docs/a/b", "/help/x/y"];

    expect(paths.map(path => routed(patterns, path))).toEqual([true, true, true, false, false, true, true, true, false]);
    expect(routed(patterns.slice(1), "/x/y")).toBe(false);
  });
});

describe("handle", () => {
  it("will run around calls and pages, outside the request's scope, with the inside in next", async () => {
    const seen: string[] = [];
    const app = compose({
      handle({ request, next }) {
        seen.push(new URL(request.url).pathname);
        expect(() => Current.get()).toThrow();
        return store.run("inside", () => next());
      },
    }, { api });

    expect(await (await app(call("where", []))).json()).toEqual(["inside", "/api/tally/where", {}]);
    expect(await (await app(page("/a"), { assets })).text()).toBe("page /a");
    expect(seen).toEqual(["/api/tally/where", "/a"]);
  });

  it("will answer with a returned Response, and pass by returning nothing", async () => {
    const app = compose({
      handle({ request }) {
        if (request.headers.has("x-answer")) return new Response("handled");
      },
    });

    expect(await (await app(page("/", { headers: { "x-answer": "1" } }), { assets })).text()).toBe("handled");
    expect(await (await app(page("/b"), { assets })).text()).toBe("page /b");
  });

  it("will pass through next's reply when it returns nothing after calling it", async () => {
    const statuses: number[] = [];
    const app = compose({
      async handle({ next }) {
        statuses.push((await next()).status);
      },
    });

    expect(await (await app(page("/c"), { assets })).text()).toBe("page /c");
    expect(statuses).toEqual([200]);
  });

  it("will warn once in dev when the app fails after a handle that returned nothing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const failing = { fetch: async () => Promise.reject(new Error("no session")) };
    const handle = () => {};

    try {
      await compose({ handle })(page("/"), { assets: failing });
      await compose({ handle }, { dev: true })(page("/"), { assets });
      expect(warn).not.toHaveBeenCalled();

      const app = compose({ handle }, { dev: true });
      const unavailable = { fetch: async () => new Response("down", { status: 503 }) };

      expect((await app(page("/"), { assets: unavailable })).status).toBe(503);
      expect((await app(page("/"), { assets: failing })).status).toBe(500);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("If handle wraps the app in something (a session, a transaction), it must return next() inside the wrapper"));
    } finally {
      warn.mockRestore();
    }
  });

  it("will forward a rewritten request, and throw for anything else", async () => {
    const app = compose({
      handle({ request, next }) {
        if (request.headers.has("x-wrap")) return Promise.resolve((next as (value: unknown) => Promise<Response>)({ tx: 1 }));
        return next(new Request("http://localhost/rewritten", request));
      },
    });

    expect(await (await app(page("/d"), { assets })).text()).toBe("page /rewritten");

    const wrapped = await app(page("/d", { headers: { "x-wrap": "1" } }), { assets });

    expect(wrapped.status).toBe(500);
    expect(error.mock.calls[0][0].message).toBe("next() forwards a Request, not an object - to wrap it, pass a function that calls it: () => next().");
  });

  it("will resolve next with mutable headers, but a 101 as is", async () => {
    const upgrade = Object.create(Response.prototype, { status: { value: 101 } }) as Response;
    const frozen = Response.redirect("http://localhost/elsewhere", 302);
    const app = compose({
      async handle({ request, next }) {
        const reply = await next();

        if (request.headers.has("x-upgrade")) return expect(reply).toBe(upgrade), reply;

        reply.headers.set("x-handled", "1");
        return reply;
      },
    });

    const redirected = await app(page("/"), { assets: { fetch: async () => frozen } });

    expect([redirected.status, redirected.headers.get("location"), redirected.headers.get("x-handled")]).toEqual([302, "http://localhost/elsewhere", "1"]);
    expect(await app(page("/", { headers: { "x-upgrade": "1" } }), { assets: { fetch: async () => upgrade } })).toBe(upgrade);
  });

  it("will throw on a second next, and on one after handle returned", async () => {
    let late!: () => Promise<Response>;
    const app = compose({
      async handle({ request, next }) {
        late = next;

        if (request.headers.has("x-twice")) {
          await next();
          await next();
        }
      },
    });

    expect((await app(page("/", { headers: { "x-twice": "1" } }), { assets })).status).toBe(500);
    expect(error.mock.calls[0][0].message).toBe("next() runs once per request.");

    await app(page("/"), { assets });
    expect(() => late()).toThrow("next() was called after handle returned - await it inside handle.");
  });

  it("will resolve next with an error reply for a reply it cannot copy", async () => {
    const statuses: number[] = [];
    const app = compose({
      async handle({ next }) {
        statuses.push((await next()).status);
        return new Response("own");
      },
    });

    expect(await (await app(page("/"), { assets: { fetch: async () => Response.error() } })).text()).toBe("own");
    expect(statuses).toEqual([500]);
  });

  it("will throw for a return value other than a Response or nothing", async () => {
    const app = compose({ handle: (() => "hello") as never });

    expect((await app(page("/"), { assets })).status).toBe(500);
    expect(error.mock.calls[0][0].message).toBe("handle returned string - return a Response, or nothing to pass.");

    await compose({ handle: (() => null) as never })(page("/"));
    expect(error.mock.calls[1][0].message).toBe("handle returned null - return a Response, or nothing to pass.");
  });

  it("will cancel the body of a next reply it discards", async () => {
    const cancel = vi.fn();
    const body = () => new ReadableStream({ cancel });
    const app = compose({
      async handle({ request, next }) {
        const reply = await next();

        if (request.headers.has("x-throw")) throw new Error("after next");
        if (request.headers.has("x-keep")) return new Response(reply.body, reply);
        return new Response("replaced");
      },
    });
    const streamed = { fetch: async () => new Response(body()) };

    expect(await (await app(page("/"), { assets: streamed })).text()).toBe("replaced");
    await app(page("/", { headers: { "x-throw": "1" } }), { assets: streamed });
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledTimes(2));

    await (await app(page("/", { headers: { "x-keep": "1" } }), { assets: streamed })).body!.cancel();
    expect(cancel).toHaveBeenCalledTimes(3);
  });

  it("will answer a thrown HttpError with its status, problem+json on a call", async () => {
    const app = compose({
      handle({ request }) {
        if (request.headers.has("x-redirect")) throw new Redirect("/login");
        throw new Taken("held");
      },
    }, { api });

    const refused = await app(page("/"), { assets });
    const redirected = await app(page("/", { headers: { "x-redirect": "1" } }), { assets });
    const called = await app(call("add", [1, 1]));

    expect([refused.status, await refused.json()]).toEqual([409, { message: "held" }]);
    expect([redirected.status, redirected.headers.get("location")]).toEqual([302, "/login"]);
    expect([called.status, await called.json()]).toMatchObject([409, { type: "Taken", detail: "held" }]);
  });

  it("will answer a request handle refused as no call when there are no routes, or they fail to load", async () => {
    const broken = { prefix: "/api", routes: () => { throw new Error("api/ failed to scan"); } };
    const handle = () => { throw new Taken("held"); };
    const called = await compose({ handle }, { api: broken })(call("add", [1, 1]));
    const bare = await compose({ handle })(call("add", [1, 1]));

    expect([called.status, await called.json()]).toEqual([409, { message: "held" }]);
    expect([bare.status, await bare.json()]).toEqual([409, { message: "held" }]);
  });

  it("will answer a call handle refused as a call, when its routes then fail to load", async () => {
    let loads = 0;
    const flaky = { prefix: "/api", routes: () => { if (loads++) throw new Error("api/ failed to scan"); return routes; } };
    const handle = () => { throw new Taken("held"); };
    const called = await compose({ handle }, { api: flaky })(call("add", [1, 1]));

    expect([called.status, called.headers.get("content-type"), await called.json()]).toEqual([409, "application/problem+json", { type: "http:HttpError", status: 409, detail: "held" }]);
  });

  it("will log anything else as a 500, its message shown in dev only", async () => {
    const handle = () => {
      throw new Error("no session");
    };

    expect(await (await compose({ handle })(page("/"), { assets })).json()).toEqual({ message: "Internal error." });
    expect(await (await compose({ handle }, { dev: true })(page("/"), { assets })).json()).toEqual({ message: "no session" });
    expect(await (await compose({ handle }, { api })(call("add", [1, 1]))).json()).toEqual({ status: 500, detail: "Internal error." });
    expect(error).toHaveBeenCalledTimes(3);
  });

  it("will log an error a call throws once, and none the client receives by class", async () => {
    const boom = new Error("no database");
    class Shut extends Error {}
    const throws = (thrown: Error) => [{ ...routes[0], calls: { boom: [] }, classes: { Shut: "Shut" }, load: () => ({ boom: async () => { throw thrown; }, Shut }) }];
    const served = (thrown: Error) => compose({ handle: ({ next }) => next() }, { api: { prefix: "/api", routes: () => throws(thrown) } })(call("boom", []));

    const refused = compose({ handle: () => { throw new Shut("shut"); } }, { api: { prefix: "/api", routes: () => throws(boom) } })(call("boom", []));

    expect(await (await served(new Shut("shut"))).json()).toEqual({ type: "Shut", detail: "shut" });
    expect(await (await refused).json()).toEqual({ type: "Shut", detail: "shut" });
    expect(error).not.toHaveBeenCalled();
    expect(await (await served(boom)).json()).toEqual({ status: 500, detail: "Internal error." });
    expect(error.mock.calls).toEqual([[boom]]);
  });

  it("will give handle the host's env and ctx, with stand-ins for what the host lacks", async () => {
    const host = { waitUntil: vi.fn(), passThroughOnException: vi.fn(), props: { a: 1 } };
    const late = Promise.reject(new Error("late"));
    const app = compose({
      handle({ env, ctx }) {
        ctx.waitUntil(late);
        ctx.passThroughOnException();
        return Response.json({ env, props: ctx.props });
      },
    });

    expect(await (await app(page("/"), { env: { NAME: "prod" } as object, ctx: host })).json()).toEqual({ env: { NAME: "prod" }, props: { a: 1 } });
    expect(host.waitUntil).toHaveBeenCalledWith(late);
    expect(host.passThroughOnException).toHaveBeenCalled();

    expect(await (await app(page("/"))).json()).toEqual({ env: {}, props: {} });
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith("waitUntil:", new Error("late")));
  });
});

describe("settle", () => {
  const tick = (ms = 1) => new Promise<void>(resolve => setTimeout(resolve, ms));

  /** `handle` in a session which closes as its function settles, and what `reply` does in it. */
  function session(below: () => unknown, sending: (args: HandleArgs) => Promise<unknown> = ({ next, settle }) => settle(next())) {
    const log: string[] = [];
    const held = new Map<string, () => void>();
    const task = (name: string) => new Promise<void>(resolve => held.set(name, resolve)).then(() => void log.push(`${name} in ${store.getStore()}`));
    const release = async (name: string) => {
      await vi.waitFor(() => expect([...held.keys()]).toContain(name));
      held.get(name)!();
    };

    const app = compose({
      handle: args => store.run("session", () => sending(args)).finally(() => log.push("closed")) as Promise<void>,
    }, {
      api: {
        prefix: "/api",
        routes: () => [
          { name: "api/(work).ts", path: ["work"], kind: "route" as const, load: () => ({ GET: below, HEAD: below }) },
          { name: "api/tally.ts", path: ["tally"], kind: "call" as const, calls: { run: [] }, load: () => ({ run: below }) },
        ],
      },
    });

    return { app, log, task, release };
  }

  it("will reply at once, and stay open for a call's background work", async () => {
    const { app, log, task, release } = session(() => {
      const { background, ctx } = Current.get();

      background(task("first").then(() => background(task("nested"))));
      ctx.waitUntil(task("second"));
      background(Promise.reject(new Error("late")));
      return "ok";
    });

    const reply = await app(call("run", []));

    expect([await reply.json(), ...log]).toEqual(["ok"]);

    await release("first");
    await release("nested");
    await vi.waitFor(() => expect(log).toEqual(["first in session", "nested in session"]));
    await release("second");
    await vi.waitFor(() => expect(log).toEqual(["first in session", "nested in session", "second in session", "closed"]));
    expect(error.mock.calls).toEqual([["waitUntil:", new Error("late")]]);
  });

  it("will stay open for work after send, and hand the host all of it", async () => {
    const waitUntil = vi.fn();
    const { app, log, task, release } = session(async () => {
      await Current.get().send(201);
      await task("after");
    });

    const reply = await app(page("/api/work"), { ctx: { waitUntil } });

    expect([reply.status, ...log]).toEqual([201]);
    await release("after");
    await Promise.all(waitUntil.mock.calls.map(([work]) => work));
    expect(log).toEqual(["after in session", "closed"]);
  });

  it("will read it as the database session open around it does", async () => {
    const SESSION = Symbol.for("@expressive/orm.session");
    const stop = vi.fn();
    const chunks = ["a", "b"];
    const read = vi.fn((_body: ReadableStream) => ({
      next: async () => (chunks.length ? { done: false, value: new TextEncoder().encode(chunks.shift()) } : { done: true }),
      stop,
    }));
    const { app, log } = session(() => new Response(new ReadableStream()));

    (globalThis as any)[SESSION] = () => read;

    try {
      const reply = await app(page("/api/work"));

      expect([await reply.text(), stop.mock.calls.length]).toEqual(["ab", 0]);
      await vi.waitFor(() => expect(log).toEqual(["closed"]));
    } finally {
      delete (globalThis as any)[SESSION];
    }
  });

  it("will roll back a database transaction open around it when its body fails", async () => {
    const FAILED = Symbol.for("@expressive/orm.failed");
    const inside: unknown[] = [];
    const { app, log } = session(() => new Response(new ReadableStream({ pull: () => { throw new Error("mid"); } }, { highWaterMark: 0 })));

    (globalThis as any)[FAILED] = () => inside.push(store.getStore());

    try {
      await expect((await app(page("/api/work"))).text()).rejects.toThrow("mid");
      await vi.waitFor(() => expect(log).toEqual(["closed"]));
      expect(inside).toEqual(["session"]);
    } finally {
      delete (globalThis as any)[FAILED];
    }
  });

  it("will not roll back a database transaction for a path no route serves", async () => {
    const FAILED = Symbol.for("@expressive/orm.failed");
    const failed = vi.fn();
    const { app } = session(() => "ok");

    (globalThis as any)[FAILED] = failed;

    try {
      expect((await app(page("/api/nothing"))).status).toBe(404);
      expect(failed).not.toHaveBeenCalled();
    } finally {
      delete (globalThis as any)[FAILED];
    }
  });

  it("will mark what next resolves, for the session not to read it again", async () => {
    let marked: unknown;
    const app = compose({ handle: async ({ next }) => void (marked = (await next() as any)[Symbol.for("@expressive/orm.bound")]) });

    await app(page("/"), { assets: { fetch: async () => new Response("file") } });
    expect(marked).toBe(true);
  });

  it("will read a reply's own stream inside, and stay open until it ends, fails or is cancelled", async () => {
    let pulls = 0;

    const { app, log } = session(() => new Response(new ReadableStream({
      async pull(controller) {
        await tick();
        log.push(`pull in ${store.getStore()}`);
        if (++pulls == 2) controller.close();
        else if (pulls == 4) controller.error(new Error("mid"));
        else controller.enqueue(new Uint8Array([65]));
      },
      cancel: () => void log.push(`cancel in ${store.getStore()}`),
    }, { highWaterMark: 0 })));

    const ended = await app(page("/api/work"));

    await tick(5);
    expect(log).toEqual([]);
    expect(await ended.text()).toBe("A");
    await vi.waitFor(() => expect(log).toEqual(["pull in session", "pull in session", "closed"]));
    log.length = 0;

    await expect((await app(page("/api/work"))).text()).rejects.toThrow("mid");
    await vi.waitFor(() => expect(log).toEqual(["pull in session", "pull in session", "closed"]));
    log.length = 0;

    await (await app(page("/api/work"))).body!.cancel();
    await vi.waitFor(() => expect(log).toEqual(["cancel in session", "closed"]));
    log.length = 0;
  });

  it("will stay open until a source cancelled mid-read has stopped", async () => {
    const { app, log } = session(async () => {
      await Current.get().send((async function* () {
        try {
          await tick(5);
          yield "a";
        } finally {
          await tick(5);
          log.push(`stopped in ${store.getStore()}`);
        }
      })());
    });

    const reader = (await app(page("/api/work"))).body!.getReader();
    const read = reader.read();

    await tick();
    await reader.cancel();
    await read;
    await vi.waitFor(() => expect(log).toEqual(["stopped in session", "closed"]));
  });

  it("will not wait on a HEAD's body, a static file's or none", async () => {
    const { app, log } = session(() => new Response(new ReadableStream()));

    expect((await app(page("/api/work", { method: "HEAD" }))).body).toBeNull();
    await vi.waitFor(() => expect(log).toEqual(["closed"]));
    log.length = 0;

    const file = await app(page("/a.txt"), { assets });

    await vi.waitFor(() => expect(log).toEqual(["closed"]));
    log.length = 0;
    expect(await file.text()).toBe("page /a.txt");

    const empty = session(() => {});

    expect((await empty.app(page("/api/work"))).status).toBe(204);
    await vi.waitFor(() => expect(empty.log).toEqual(["closed"]));
  });

  it("will send its reply where handle doesn't wait for it, ignoring what handle returns", async () => {
    const own = vi.fn();
    const { app } = session(() => "app", async ({ next, settle }) => {
      void settle(next().then(reply => new Response(reply.body, { status: 202 })));
      return new Response(new ReadableStream({ cancel: own }));
    });

    const reply = await app(page("/api/work"));

    expect([reply.status, await reply.text()]).toEqual([202, "app"]);
    expect(own).toHaveBeenCalled();
  });

  it("will drop the app's reply for another, and refuse next() after it", async () => {
    const cancel = vi.fn();
    const { app } = session(() => new Response(new ReadableStream({ cancel })), async ({ next, settle }) => {
      await next();
      await settle(new Response("other"));
      await next();
    });

    expect(await (await app(page("/api/work"))).text()).toBe("other");
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(new Error("next() was called after settle() sent the reply.")));
    expect(cancel).toHaveBeenCalled();
  });

  it("will log a throw after the reply, and answer with one before it", async () => {
    const late = session(() => "ok", async ({ next, settle }) => {
      await settle(next());
      await settle(new Response());
    });

    expect(await (await late.app(page("/api/work"))).text()).toBe("ok");
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(new Error("settle() runs once per request.")));

    const wrong = session(() => "ok", ({ next, settle }) => settle(next as never));

    expect((await wrong.app(page("/api/work"))).status).toBe(500);
    expect(error).toHaveBeenCalledWith(new TypeError("settle() sends a Response, not function - pass it next(), called: settle(next())."));
  });

  it("will cancel the reply it was sending where handle throws at once", async () => {
    const cancel = vi.fn();
    const { app } = session(() => new Response(new ReadableStream({ cancel })), async ({ next, settle }) => {
      void settle(next());
      throw new Error("handler");
    });

    expect((await app(page("/api/work"))).status).toBe(500);
    await vi.waitFor(() => expect(cancel).toHaveBeenCalled());
  });

  it("will throw once handle has returned", async () => {
    let settle!: HandleArgs["settle"];
    const { app } = session(() => "ok", async args => void ({ settle } = args));

    await app(page("/api/work"));
    await expect(settle(new Response())).rejects.toThrow("settle() was called after handle returned");
  });

  it("will keep handle's own waitUntil work inside", async () => {
    const { app, log, task, release } = session(() => "ok", ({ ctx, next, settle }) => {
      ctx.waitUntil(task("own"));
      return settle(next());
    });

    await (await app(page("/api/work"))).text();
    await release("own");
    await vi.waitFor(() => expect(log).toEqual(["own in session", "closed"]));
  });
});

describe("refuse", () => {
  it("will keep a status in 4xx or 5xx only", async () => {
    const odd = Object.assign(new HttpError("odd"), { status: 200 });

    expect(refuse(new NotFound("gone"), false).status).toBe(404);
    expect(refuse(odd, false).status).toBe(500);
    expect(await refuse("thrown", true).json()).toEqual({ message: "Internal error." });
  });
});
