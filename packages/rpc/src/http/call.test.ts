import { describe, expect, it, vi } from "vitest";

import { Model } from "@expressive/mvc";

import type { Endpoint, Seats } from "../call";
import { Current, install } from "../context";
import { Cookies } from "../cookies";
import { Forbidden, MethodNotAllowed } from "../errors";
import { serve } from "../remote";
import { route } from "../route";
import { dispatch, failure, handler, scoped } from "./call";

function request(url: string, name: string | undefined, body?: string, type = "application/json", extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { "content-type": type, ...extra };
  return { method: "POST", url: name ? `${url.replace(/\/$/, "")}/${name}` : url, headers, body };
}

function fetched({ method, url, headers, body }: ReturnType<typeof request>) {
  return new Request(`http://localhost${url}`, { method, headers, body: method === "GET" ? undefined : body });
}

async function sent(endpoints: Endpoint[], req: ReturnType<typeof request>, dev = false, seats?: Seats) {
  const response = await dispatch(fetched(req), () => endpoints, dev, seats);
  const text = await response.text();

  return { status: response.status, body: text ? JSON.parse(text) : undefined, headers: Object.fromEntries(response.headers) };
}

async function send(endpoints: Endpoint[], req: ReturnType<typeof request>, dev = false, seats?: Seats) {
  const { status, body } = await sent(endpoints, req, dev, seats);
  return { status, body };
}

const signed = (calls: Record<string, unknown>) => Object.fromEntries(Object.keys(calls).map(name => [name, []]));

describe("call dispatch", () => {
  const calls: Record<string, unknown> = {
    add: async (a: number, b: number) => a + b,
    none: async () => {},
    fail: async () => { throw new Error("Nope"); },
    value: 1,
  };
  class Limit extends Error {
    status = 409;
    constructor(public limit: number) { super(`Over ${limit}`); }
  }
  class Hard extends Limit {}
  class Strange extends Error { status = 200; }

  calls.limit = async () => { throw new Hard(3); };
  calls.strange = async () => { throw new Strange("Odd"); };
  calls.moved = async () => { throw Object.assign(new Strange("Moved"), { status: 302 }); };

  const signatures = { ...signed(calls), add: ["a", "b"] };
  const endpoints: Endpoint[] = [
    { pattern: ["tally"], signatures, exports: async () => ({ calls, classes: {} }) },
    { pattern: ["shared"], signatures: {}, exports: async () => ({ calls: {}, classes: { "/shared#Limit": Limit, "/shared#Strange": Strange } }) },
  ];

  it("will reply with a call's value as JSON, and 204 for undefined", async () => {
    expect(await sent(endpoints, request("/tally", "add", "[1, 2]"))).toEqual({ status: 200, body: 3, headers: { "content-type": "application/json" } });
    expect(await sent(endpoints, request("/tally", "none"))).toEqual({ status: 204, body: undefined, headers: {} });
  });

  it("will take arguments keyed by parameter name", async () => {
    expect(await send(endpoints, request("/tally", "add", '{"b": 2, "a": 1}'))).toEqual({ status: 200, body: 3 });
  });

  it("will reply a gate's refusal as a call's error, and a gate's answer as is", async () => {
    const refused = await send(endpoints, request("/tally", "add", "[1, 2]"), false, async pattern => (pattern.length ? () => { throw new Limit(2); } : undefined));
    const answered = await dispatch(fetched(request("/tally", "add", "[1, 2]")), () => endpoints, false, async pattern => (pattern.length ? () => new Response("gated") : undefined));

    expect(refused).toEqual({ status: 409, body: { type: "/shared#Limit", detail: "Over 2", limit: 2, status: 409 } });
    expect(await answered.text()).toBe("gated");
  });

  it("will reply an error loading the folder's gates as a call's error", async () => {
    expect(await send(endpoints, request("/tally", "add", "[1, 2]"), false, async () => { throw new Error("No gate."); })).toEqual({ status: 500, body: { status: 500, detail: "Internal error." } });
  });

  it("will wrap a call in a gate's next, resolving its reply", async () => {
    const statuses: number[] = [];
    const gate = async () => void statuses.push((await Current.get().next()).status);

    expect(await send(endpoints, request("/tally", "add", "[1, 2]"), false, async () => gate)).toEqual({ status: 200, body: 3 });
    expect(statuses).toEqual([200, 200]);
  });

  it("will give a call its folder's params and each gate its own, decoded", async () => {
    const seen: unknown[] = [];
    const params = async () => Current.get().params;
    const at = (...pattern: string[]): Endpoint => ({ pattern, signatures: { params: [] }, exports: async () => ({ calls: { params }, classes: {} }) });
    const folders = [at("blog", ":slug", "*"), at("raw", ":id"), at("room", ":id", "note", ":id")];
    const seats: Seats = async pattern => (pattern.length ? () => void seen.push([pattern.join("/"), Current.get().params]) : undefined);

    expect(await send(folders, request("/blog/a%20b/c/d", "params"), false, seats)).toEqual({ status: 200, body: { slug: "a b", "*": "c/d" } });
    expect(await send(folders, request("/raw/%E0", "params"))).toEqual({ status: 200, body: { id: "%E0" } });
    expect(seen.splice(0)).toEqual([["blog", {}], ["blog/:slug", { slug: "a b" }], ["blog/:slug/*", { slug: "a b", "*": "c/d" }]]);

    expect(await send(folders, request("/room/1/note/2", "params"), false, seats)).toEqual({ status: 200, body: { id: "2" } });
    expect(seen).toEqual([["room", {}], ["room/:id", { id: "1" }], ["room/:id/note", { id: "1" }], ["room/:id/note/:id", { id: "2" }]]);
  });

  it("will reply 404 alike to an unknown path, an unknown name and a non-function", async () => {
    const missing = { status: 404, body: { type: "http:NotFound", status: 404, detail: "Not found." } };

    expect(await send(endpoints, request("/nope", "add", "[]"))).toEqual(missing);
    expect(await send(endpoints, request("/tally", "subtract", "[]"))).toEqual(missing);
    expect(await send(endpoints, request("/tally", "toString", "[]"))).toEqual(missing);
    expect(await send(endpoints, request("/tally", "value", "[]"))).toEqual(missing);
    expect(await send(endpoints, request("/", undefined, "[]"))).toEqual(missing);
  });

  it("will refuse a request to a call that is not a JSON POST, or comes from another site", async () => {
    const get = await sent(endpoints, Object.assign(request("/tally", "add"), { method: "GET" }));

    expect([get.status, get.headers.allow, get.body.type]).toEqual([405, "POST", "http:MethodNotAllowed"]);
    expect(await send(endpoints, request("/tally", "add", "[1, 2]", "text/plain"))).toEqual({ status: 415, body: { type: "http:HttpError", status: 415, detail: "A call's content-type is application/json." } });
    expect((await send(endpoints, request("/tally", "add", "[1, 2]", "application/json", { "sec-fetch-site": "cross-site" }))).status).toBe(403);
  });

  it("will reply 400 to a body it cannot read as arguments", async () => {
    expect(await send(endpoints, request("/tally", "add", "{"))).toEqual({ status: 400, body: { type: "http:BadRequest", status: 400, detail: "The body is not valid JSON." } });
    expect((await send(endpoints, request("/tally", "add", '{"c": 1}'))).status).toBe(400);
  });

  it("will hide a thrown error's message outside development", async () => {
    expect(await send(endpoints, request("/tally", "fail", "[]"))).toEqual({ status: 500, body: { status: 500, detail: "Internal error." } });

    const { body } = await send(endpoints, request("/tally", "fail", "[]"), true);
    expect(body.detail).toBe("Nope");
    expect(body.stack).toContain("Error: Nope");
  });

  it("will send an exported error class's id, status and fields, even from a subclass", async () => {
    expect(await send(endpoints, request("/tally", "limit", "[]"))).toEqual({
      status: 409,
      body: { type: "/shared#Limit", detail: "Over 3", status: 409, limit: 3 },
    });
  });

  it("will keep a status outside 3xx, 4xx and 5xx to 500, and a 3xx to 400, with the error's own in the body", async () => {
    expect(await send(endpoints, request("/tally", "strange", "[]"))).toEqual({ status: 500, body: { type: "/shared#Strange", status: 200, detail: "Odd" } });
    expect(await send(endpoints, request("/tally", "moved", "[]"))).toEqual({ status: 400, body: { type: "/shared#Strange", status: 302, detail: "Moved" } });
  });
});

describe("handler", () => {
  const tree = { tally: { add: async (a: number, b: number) => a + b } };

  it("will answer a call", async () => {
    const response = await handler(tree)(fetched(request("/tally", "add", "[1, 2]")));

    expect(await response!.json()).toBe(3);
  });

  it("will pass on a request that is not a call", async () => {
    expect(await handler(tree)(new Request("http://localhost/tally"))).toBeUndefined();
    expect(await handler(tree)(new Request("http://localhost/"))).toBeUndefined();
  });

  it("will answer calls only under its base, matching folders beneath it", async () => {
    const handle = handler(tree, { base: "/api/v1" });
    const response = await handle(fetched(request("/api/v1/tally", "add", "[1, 2]")));

    expect(await response!.json()).toBe(3);
    expect(await handle(fetched(request("/tally", "add", "[1, 2]")))).toBeUndefined();
    expect(await handle(fetched(request("/api/tally", "add", "[1, 2]")))).toBeUndefined();
    expect(await handle(fetched(request("/api/v1/other", "add", "[1, 2]")))).toBeUndefined();
  });

  it("will refuse arguments by name without signatures, and take them with", async () => {
    const keyed = request("/tally", "add", '{"a": 1, "b": 2}');
    const refused = (await handler(tree)(fetched(keyed)))!;
    const signed = handler(tree, { signatures: { "tally/add": ["a", "b"] } } as never);

    expect([refused.status, (await refused.json()).detail]).toEqual([400, "Send the arguments as a JSON array - this server knows them by position only."]);
    expect(await (await signed(fetched(keyed)))!.json()).toBe(3);
  });

  it("will refuse a request to a call that is not a JSON POST, a HEAD without a body", async () => {
    const response = (await handler(tree)(fetched(Object.assign(request("/tally", "add"), { method: "PUT" }))))!;
    const head = (await handler(tree)(fetched(Object.assign(request("/tally", "add"), { method: "HEAD" }))))!;

    expect([response.status, response.headers.get("allow")]).toEqual([405, "POST"]);
    expect([head.status, head.headers.get("allow"), await head.text()]).toEqual([405, "POST", ""]);
  });

  it("will leave cross-site requests to the app's own CORS", async () => {
    const response = (await handler(tree)(fetched(request("/tally", "add", "[1, 2]", "application/json", { "sec-fetch-site": "cross-site" }))))!;

    expect(await response.json()).toBe(3);
  });

  it("will send allow only with its own refusal, not a call's MethodNotAllowed", async () => {
    const response = (await handler({ no: async () => { throw new MethodNotAllowed("No."); } })(fetched(request("/", "no"))))!;

    expect([response.status, response.headers.get("allow")]).toEqual([405, null]);
  });
});

describe("handler of a tree", () => {
  install();

  class Session extends Model {
    user = "";

    protected new() {
      const token = Current.get().request.headers.get("authorization");

      if (!token) throw new Forbidden("Sign in.");

      this.user = token;
    }
  }

  class Duplicate extends Error {
    status = 409;
  }

  const api = route(() => void Session.new(), {
    whoami: async () => Session.get().user,
    claim: {
      create: async (name: string) => { throw new Duplicate(`${name} exists`); },
      fail: async () => { throw new Error("Nope"); },
      path: async () => Current.get().url.pathname,
    },
  });

  const answer = async (handle: ReturnType<typeof handler>, url: string, name: string | undefined, body = "[]", token?: string) => {
    const response = await handle(fetched(request(url, name, body, "application/json", token ? { authorization: token } : {})));
    return response && { status: response.status, body: await response.json() };
  };

  it("will answer a call at its place in the tree, behind the gates along it", async () => {
    const handle = handler(api);

    expect(await answer(handle, "/", "whoami", "[]", "ada")).toEqual({ status: 200, body: "ada" });
    expect(await answer(handle, "/claim", "path", "[]", "ada")).toEqual({ status: 200, body: "/claim/path" });
    expect(await answer(handle, "/", "whoami")).toEqual({ status: 403, body: { type: "http:Forbidden", detail: "Sign in.", status: 403 } });
  });

  it("will send a listed error class by its id, and hide the rest outside development", async () => {
    expect(await answer(handler(api, { errors: { Duplicate } }), "/claim", "create", '["a"]', "ada")).toEqual({
      status: 409,
      body: { type: "Duplicate", detail: "a exists", status: 409 },
    });
    expect(await answer(handler(api), "/claim", "create", '["a"]', "ada")).toEqual({ status: 500, body: { status: 500, detail: "Internal error." } });
    expect(await answer(handler(api), "/claim", "fail", "[]", "ada")).toEqual({ status: 500, body: { status: 500, detail: "Internal error." } });
  });

  it("will pass on no call at the path, and reply 400 to arguments it cannot read", async () => {
    const handle = handler(api);

    expect(await answer(handle, "/claim", "missing")).toBeUndefined();
    expect(await answer(handle, "/claim", undefined, "[]", "ada")).toBeUndefined();
    expect(await answer(handle, "/claim", "path", "{", "ada")).toEqual({ status: 400, body: { type: "http:BadRequest", status: 400, detail: "The body is not valid JSON." } });
  });

  it("will answer only under its base", async () => {
    const handle = handler(api, { base: "/api" });

    expect(await answer(handle, "/api/claim", "path", "[]", "ada")).toEqual({ status: 200, body: "/api/claim/path" });
    expect(await answer(handle, "/claim", "path", "[]", "ada")).toBeUndefined();
  });

  it("will throw if a name in the tree is reserved", () => {
    expect(() => handler({ a: { with: async () => {} } })).toThrow("a.with is reserved for the client");
  });
});

describe("failure", () => {
  it("will reply an error as a call would, with the headers given", async () => {
    class Gone extends Error { status = 410; }
    const endpoints: Endpoint[] = [{ pattern: [], signatures: {}, exports: async () => ({ calls: {}, classes: { "#Gone": Gone } }) }];
    const response = await failure(new Gone("Gone"), endpoints, false, { "x-a": "1" });

    expect(response.status).toBe(410);
    expect(response.headers.get("x-a")).toBe("1");
    expect(response.headers.get("content-type")).toBe("application/problem+json");
    expect(await response.json()).toEqual({ type: "#Gone", detail: "Gone", status: 410 });
  });
});

describe("headers from a call", () => {
  install();

  class Session extends Cookies {
    static options = { seen: { httpOnly: false } };
    session?: string = undefined;
    seen?: string = undefined;
  }

  const calls = {
    login: async () => {
      Session.set({ session: "abc", seen: "1" });
      Current.get().setHeader("cache-control", "no-store");
      Current.get().setHeader("content-type", "text/plain");
      return true;
    },
    logout: async () => {
      Session.set({ session: undefined });
      throw new Error("Signed out.");
    },
  };
  const endpoints: Endpoint[] = [{ pattern: ["auth"], signatures: signed(calls), exports: async () => ({ calls, classes: {} }) }];

  it("will add them to the reply, keeping the reply's own", async () => {
    const response = await dispatch(fetched(request("/auth", "login", "[]")), () => endpoints, false);

    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie()).toEqual(["session=abc; Path=/; HttpOnly; SameSite=Lax", "seen=1; Path=/; SameSite=Lax"]);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(await response.json()).toBe(true);
  });

  it("will add them to a failure too", async () => {
    const response = await dispatch(fetched(request("/auth", "logout", "[]", "application/json", { cookie: "session=abc" })), () => endpoints, false);

    expect(response.status).toBe(500);
    expect(response.headers.getSetCookie()).toEqual(["session=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax"]);
  });
});

describe("scoped", () => {
  install();

  class Prefs extends Cookies {
    theme?: string = undefined;
  }

  class App {
    label = "app";

    async fetch(request: Request): Promise<Response | undefined> {
      const { pathname } = new URL(request.url);

      if (pathname === "/none") return undefined;
      if (pathname === "/plain") return new Response("plain");
      if (pathname === "/again") {
        // what a call answered inside the route already carries
        Prefs.set({ theme: "dark" });
        return new Response("again", { headers: { "set-cookie": "theme=dark; Path=/; HttpOnly; SameSite=Lax" } });
      }

      Prefs.set({ theme: Prefs.get().theme === "dark" ? "light" : "dark" });
      Current.get().setHeader("cache-control", "no-store");

      return Response.json({ at: Current.get().url.pathname, label: this.label }, { headers: { "cache-control": "max-age=1" } });
    }

    scheduled() {
      return this.label;
    }
  }

  it("will run an entry's fetch in the request's scope, adding what it set to the response", async () => {
    const app = scoped(new App());
    const response = (await app.fetch(new Request("http://localhost/flip", { headers: { cookie: "theme=dark" } })))!;

    expect(await response.json()).toEqual({ at: "/flip", label: "app" });
    expect(response.headers.getSetCookie()).toEqual(["theme=light; Path=/; HttpOnly; SameSite=Lax"]);
    expect(response.headers.get("cache-control")).toBe("max-age=1");
    expect(app.scheduled()).toBe("app");
  });

  it("will pass a response through untouched when nothing was set, and nothing when there is none", async () => {
    const app = scoped(new App());
    const plain = new Request("http://localhost/plain");

    expect(await (await app.fetch(plain))!.text()).toBe("plain");
    expect(await app.fetch(new Request("http://localhost/none"))).toBeUndefined();
  });

  it("will not repeat a cookie the response already sets", async () => {
    const response = (await scoped(new App()).fetch(new Request("http://localhost/again")))!;

    expect(response.headers.getSetCookie()).toEqual(["theme=dark; Path=/; HttpOnly; SameSite=Lax"]);
  });

  it("will leave a Model its fetch builds alive past the request", async () => {
    class Cache extends Model {}
    let cache!: Cache;

    await scoped({ fetch: async (_: Request) => void (cache = Cache.new()) }).fetch(new Request("http://localhost/"));

    expect(cache.get(null)).toBe(false);
  });

  it("will leave an entry without a fetch as it is", () => {
    const entry = { scheduled() {} };

    expect(scoped(entry as { fetch?: undefined })).toBe(entry);
  });
});

describe("a server the app runs", () => {
  const fresh = async () => {
    vi.resetModules();

    const { Model } = await import("@expressive/mvc");
    const { Current } = await import("../context");
    const { Cookies } = await import("../cookies");
    const { route } = await import("../route");
    const { handler, scoped } = await import("./call");

    class Session extends Cookies {
      token?: string = undefined;
    }

    class User extends Model {
      name = "";
    }

    return { Current, Session, User, route, handler, scoped };
  };

  it("will resolve Current, cookies and a gate's Models without install()", async () => {
    const { Current, Session, User, route, handler } = await fresh();
    const api = {
      auth: { login: async (token: string) => void Session.set({ token }) },
      me: route(() => void (User.new().name = Session.get().token!), {
        whoami: async () => [Current.get().url.pathname, User.get().name],
      }),
    };
    const handle = handler(api, { base: "/api" });

    const login = (await handle(fetched(request("/api/auth", "login", '["ada"]'))))!;
    const whoami = (await handle(fetched(request("/api/me", "whoami", "[]", "application/json", { cookie: "token=ada" }))))!;

    expect(login.headers.get("set-cookie")).toContain("token=ada");
    expect(await whoami.json()).toEqual(["/api/me/whoami", "ada"]);
  });

  it("will scope the app's own routes without install()", async () => {
    const { Current, scoped } = await fresh();
    const app = scoped({ fetch: async (request: Request) => new Response(Current.get().url.pathname + (request === Current.get().request ? "" : "?")) });

    expect(await (await app.fetch(new Request("http://localhost/events")))!.text()).toBe("/events");
  });
});

describe("a class a call serves", () => {
  install();

  class Role extends Model {
    name = Current.get().request.headers.get("role") ?? "";

    protected new() {
      if (!this.name) throw new Forbidden("Sign in.");
    }
  }

  class Base {
    static others: Record<string, Function> = {};

    static async serve(this: typeof Base, body: { to?: string }, reach: (type: Function, run: () => unknown) => Promise<unknown>) {
      const { name } = this;

      return body.to ? `${name} > ${await reach(Base.others[body.to], () => `${body.to} as ${Role.get(false)?.name ?? "anyone"}`)}` : name;
    }
  }

  class Open extends Base {}
  class Peer extends Base {}
  class Admin extends Base {}
  class Shut extends Base {}
  class Stray extends Base {}
  class Moved extends Base {}
  class Plain extends Base {}

  const body = (to?: string) => JSON.stringify([{ to }]);

  describe("in a tree", () => {
    const gates = vi.fn();
    const held = serve({ "/api/notes/Open": Open, "/api/notes/Peer": Peer, "/api/admin/users/Admin": Admin, "/api/shut/Shut": Shut, "/api/notes/Moved": Moved, "/api/notes/plain": Plain });
    const tree = {
      notes: { Open: held["/api/notes/Open"], Peer: held["/api/notes/Peer"], Moved: held["/api/notes/Peer"], plain: async () => "plain" },
      admin: route(() => void (gates(), Role.new()), { users: { Admin: held["/api/admin/users/Admin"] } }),
      shut: route(() => new Response("shut"), { Shut: held["/api/shut/Shut"] }),
    };
    const handle = handler(tree, { base: "/api" });

    const ask = async (to?: string, role?: string) => {
      Base.others = { Peer, Admin, Shut, Stray, Moved, Plain };

      const response = await handle(fetched(request("/api/notes", "Open", body(to), "application/json", role ? { role } : {})));

      return { status: response!.status, body: await response!.json() };
    };

    it("will answer through its static serve", async () => {
      expect(await ask()).toEqual({ status: 200, body: "Open" });
    });

    it("will reach a class of the same module at once", async () => {
      expect(await ask("Peer")).toEqual({ status: 200, body: "Open > Peer as anyone" });
      expect(gates).not.toHaveBeenCalled();
    });

    it("will reach another class inside its gates", async () => {
      expect(await ask("Admin", "root")).toEqual({ status: 200, body: "Open > Admin as root" });
      expect(gates).toHaveBeenCalledTimes(1);
      expect(await ask("Admin")).toEqual({ status: 403, body: { type: "http:Forbidden", detail: "Sign in.", status: 403 } });
    });

    it("will not reach a class whose gates answer, or one no call serves", async () => {
      const refused = (name: string) => ({ status: 403, body: { type: "http:Forbidden", detail: `${name} can't be reached by this request.`, status: 403 } });

      expect(await ask("Shut")).toEqual(refused("Shut"));
      expect(await ask("Stray")).toEqual(refused("Stray"));
      expect(await ask("Moved")).toEqual(refused("Moved"));
      expect(await ask("Plain")).toEqual(refused("Plain"));
    });
  });

  describe("reaching past its own gates", () => {
    class Jar extends Cookies {
      sid?: string = undefined;
      flash?: string = undefined;
    }

    class Closed extends Base {}
    class Loud extends Base {}
    class Twice extends Base {}
    class Thrower extends Base {}

    class Root {
      static async serve(this: typeof Root, _body: unknown, reach: (type: Function, run: () => unknown) => Promise<unknown>) {
        Jar.set({ sid: "rotated" });
        Current.get().setHeader("x-root", "1");

        const tried = [];

        for (const type of [Closed, Loud, Thrower, Twice]) tried.push(await reach(type, () => true).catch(() => false));

        const [, twice] = await Promise.allSettled([reach(Loud, () => true), reach(Loud, () => true)]);

        Current.get().setHeader("x-after", "1");

        return [...tried, (twice as PromiseRejectedResult).reason.message];
      }
    }

    const held = serve({ "/Root": Root, "/closed/Closed": Closed, "/loud/Loud": Loud, "/thrower/Thrower": Thrower, "/a/Twice": Twice, "/b/Twice": Twice });
    const handle = handler({
      Root: held["/Root"],
      closed: route(() => new Response("shut", { status: 401, headers: { "x-closed": "1", "set-cookie": "closed=1" } }), { Closed: held["/closed/Closed"] }),
      thrower: route(() => {
        Jar.set({ flash: "thrown" });
        Current.get().setHeader("x-thrower", "1");

        throw new Forbidden("No.");
      }, { Thrower: held["/thrower/Thrower"] }),
      loud: route(() => {
        Jar.set({ flash: "seen" });
        Current.get().setHeader("x-loud", "1");
      }, { Loud: held["/loud/Loud"] }),
      a: { Twice: held["/a/Twice"] },
      b: { Twice: held["/b/Twice"] },
    });

    it("will keep what the call adds to the reply, and drop what the other gates add", async () => {
      const response = await handle(fetched(request("/", "Root", "[{}]")));

      expect(await response!.json()).toEqual([false, true, false, false, "A request reaches one class at a time - await a reach before the next."]);
      expect(response!.headers.get("x-root")).toBe("1");
      expect(response!.headers.get("x-after")).toBe("1");
      expect(["x-loud", "x-closed", "x-thrower"].map(name => response!.headers.get(name))).toEqual([null, null, null]);
      expect(response!.headers.getSetCookie()).toEqual(["sid=rotated; Path=/; HttpOnly; SameSite=Lax"]);
    });
  });

  describe("among endpoints", () => {
    class Note extends Base {}
    class Mate extends Base {}
    class Boss extends Base {}
    class Shed extends Base {}
    class Late extends Base {}
    class Team extends Base {}
    class File extends Base {}

    class Unit extends Base {}
    class Leaf extends Base {}

    const others: Record<string, Function> = { Mate, Boss, Shed, Late, Team, File, Stray, Unit };

    const seen = vi.fn();
    const held = serve({ "/api/org/:org/notes/Note": Note, "/api/org/:org/notes/Mate": Mate, "/api/org/:org/people/Boss": Boss, "/api/team/:team/Team": Team, "/api/files/*/File": File, "/api/files/*/Leaf": Leaf, "/api/shut/Shed": Shed, "/api/unit/:org/Unit": Unit });
    const at = (pattern: string[], calls: Record<string, unknown>): Endpoint => ({ pattern, signatures: signed(calls), exports: async () => ({ calls, classes: {} }) });
    const endpoints: Endpoint[] = [
      at(["org", ":org", "notes"], { Note: held["/api/org/:org/notes/Note"], Mate: held["/api/org/:org/notes/Mate"] }),
      at(["org", ":org", "people"], { Boss: held["/api/org/:org/people/Boss"] }),
      at(["team", ":team"], { Team: held["/api/team/:team/Team"] }),
      at(["unit", ":org"], { Unit: held["/api/unit/:org/Unit"] }),
      at(["files", "*"], { File: held["/api/files/*/File"], Leaf: held["/api/files/*/Leaf"] }),
      at(["shut"], { Shed: held["/api/shut/Shed"] }),
      { pattern: ["late"], signatures: { Late: [] }, exports: async () => ({ calls: serve({ "/api/late/Late": Late }) && { Late: serve({ "/api/late/Late": Late })["/api/late/Late"] }, classes: {} }) },
      { pattern: ["broken"], signatures: { Gone: [] }, exports: async () => { throw new Error("No module."); } },
    ];

    const seats: Seats = async pattern => {
      const folder = pattern.join("/");

      if (folder === "shut") return () => new Response("shut");
      if (folder === "org/:org/people") return () => void (seen(Current.get().params), Current.get().setHeader("x-people", "1"), Role.new());
    };

    const ask = async (to?: string, role?: string) => {
      Base.others = others;

      const response = await dispatch(fetched(request("/api/org/a%20b/notes", "Note", body(to), "application/json", role ? { role } : {})), () => endpoints, false, seats, 1);

      return { status: response.status, body: await response.json() };
    };

    const refused = (name: string) => ({ status: 403, body: { type: "http:Forbidden", detail: `${name} can't be reached by this request.`, status: 403 } });

    it("will reach a class of the same module at once", async () => {
      expect(await ask()).toEqual({ status: 200, body: "Note" });
      expect(await ask("Mate")).toEqual({ status: 200, body: "Note > Mate as anyone" });
      expect(seen).not.toHaveBeenCalled();
    });

    it("will reach another class inside its gates, with the params the request shares", async () => {
      expect(await ask("Boss", "root")).toEqual({ status: 200, body: "Note > Boss as root" });
      expect(seen).toHaveBeenCalledExactlyOnceWith({ org: "a b" });
      expect(await ask("Boss")).toEqual({ status: 403, body: { type: "http:Forbidden", detail: "Sign in.", status: 403 } });
    });

    it("will reach a class beside it behind a rest path, and drop what another's gates add to the reply", async () => {
      Base.others = { Leaf };

      const beside = await dispatch(fetched(request("/api/files/a/b", "File", body("Leaf"))), () => endpoints, false, seats, 1);

      expect(await beside.json()).toBe("File > Leaf as anyone");

      Base.others = others;

      const other = await dispatch(fetched(request("/api/org/acme/notes", "Note", body("Boss"), "application/json", { role: "root" })), () => endpoints, false, seats, 1);

      expect(await other.json()).toBe("Note > Boss as root");
      expect(other.headers.get("x-people")).toBeNull();
    });

    it("will find a class in a module not loaded yet", async () => {
      expect(await ask("Late")).toEqual({ status: 200, body: "Note > Late as anyone" });
    });

    it("will not reach a class behind a param the request lacks or holds elsewhere, a rest path, a gate's answer or no call", async () => {
      expect(await ask("Team")).toEqual(refused("Team"));
      expect(await ask("Unit")).toEqual(refused("Unit"));
      expect(await ask("File")).toEqual(refused("File"));
      expect(await ask("Shed")).toEqual(refused("Shed"));
      expect(await ask("Stray")).toEqual(refused("Stray"));
    });
  });
});
