import { AsyncLocalStorage } from "node:async_hooks";

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Context, get, set, Model } from "@expressive/mvc";

import { bind, Current, headersOf, install, layer, within, type Gate, type Seat } from "./context";
import { Cookies } from "./cookies";
import { Forbidden, Redirect } from "./errors";

const request = (url = "/", cookie = "") => new Request(`http://localhost${url}`, { headers: { cookie } });
const call = <T>(segments: string[], run: () => T) => within(request("/" + segments.join("/")), segments, run);

beforeAll(() => install());

const count = (context: Context): number => [...context.scope].reduce((sum, child) => sum + count(child), 1);
const walk = <T>(req: Request, segments: string[], seats: (Seat | Gate | undefined)[], run: () => T) => within(req, segments, run, seats);

describe("server get", () => {
  it("will leave a bare context lookup outside a call to the host", async () => {
    expect(Context.get()).toBe(Context.root);
    expect(await call(["bare"], () => Context.get())).not.toBe(Context.root);
  });

  it("will throw outside a call", () => {
    class Tally extends Model {}
    expect(() => Tally.get()).toThrow("Server Model resolves only within a request.");
  });

  it("will find what context provides, or throw if missing unless optional", async () => {
    class Missing extends Model {}

    await call([], () => {
      expect(Current.get()).toBeInstanceOf(Current);
      expect(Missing.get(false)).toBeUndefined();
      expect(() => Missing.get()).toThrow("Could not find");
    });
  });
});

describe("seats", () => {

  it("will seat a layer's default as a call walks through it, found by get() there and below", async () => {
    class Blog extends Model {}

    expect(await walk(request(), ["blog"], [undefined, Blog], () => Blog.get())).toBeInstanceOf(Blog);
    expect(await walk(request(), ["blog", "a"], [undefined, Blog], () => Blog.get())).toBeInstanceOf(Blog);
    await expect(walk(request(), ["docs"], [], () => Blog.get())).rejects.toThrow("Could not find Blog in context.");
  });

  it("will end a request's seats and layers with it, whether it succeeds or fails", async () => {
    class Leaf extends Model {}
    class Denied extends Model {
      protected async new() {
        throw new Forbidden("No.");
      }
    }

    await walk(request(), [], [], () => {});
    const before = count(Context.root);
    const leaf = await walk(request(), ["p", "q", "r"], [undefined, undefined, undefined, Leaf], () => Leaf.get());
    await expect(walk(request(), ["p", "x", "y"], [undefined, undefined, Leaf, Denied], () => {})).rejects.toThrow("No.");

    expect(leaf.get(null)).toBe(true);
    expect(count(Context.root)).toBe(before);
  });

  it("will give overlapping requests their own seat", async () => {
    class Tally extends Model {}
    let finish!: () => void;
    const open = new Promise<void>(resolve => (finish = resolve));

    let first!: Tally;
    const held = walk(request(), ["tally"], [undefined, Tally], async () => {
      first = Tally.get();
      await open;
    });
    const quick = await walk(request(), ["tally"], [undefined, Tally], () => Tally.get());

    expect(quick).not.toBe(first);
    expect(quick.get(null)).toBe(true);
    expect(first.get(null)).toBe(false);
    finish();
    await held;
    expect(first.get(null)).toBe(true);
  });

  it("will share a seat among one request's calls, a deeper layer's over one above", async () => {
    class Page extends Model {}
    const req = request();
    const at = (segments: string[]) => within(req, segments, () => Page.get(), [undefined, ...segments.map(() => Page)]);

    await within(req, [], async () => {
      const above = await at(["blog"]);
      const a = await at(["blog", "a"]);

      expect(a).not.toBe(above);
      expect(await at(["blog", "b"])).not.toBe(a);
      expect(await within(req, ["blog", "a", "x"], () => Page.get(), [undefined, Page, Page])).toBe(a);
      expect(await at(["blog"])).toBe(above);
    });
  });

  it("will replace a seat whose class changed within a request, ending the seats below", async () => {
    class Before extends Model {}
    class After extends Model {}
    class Post extends Model {}
    const req = request();

    await within(req, [], async () => {
      const [before, post] = await within(req, ["blog", "a"], () => [Before.get(), Post.get()], [undefined, Before, Post]);
      const after = await within(req, ["blog"], () => After.get(), [undefined, After]);

      expect(before.get(null)).toBe(true);
      expect(post.get(null)).toBe(true);
      expect(after).toBeInstanceOf(After);
    });
  });

  it("will resolve fields from the context the seat lives in", async () => {
    class Tally extends Model { current = get(Current); }

    const url = await walk(request("/tally"), ["tally"], [undefined, Tally], () => Tally.get().current.url.pathname);
    expect(url).toBe("/tally");
  });

  it("will provide a seat's children there and below, a lazy one once its owner reads it", async () => {
    class Total extends Model { value = 0; }
    class Draft extends Model {}
    class Tally extends Model {
      total = new Total();
      draft = set(() => new Draft());
    }

    const [total, draft] = await walk(request(), ["tally", "x"], [undefined, Tally], () => {
      const tally = Tally.get();

      expect(Total.get()).toBe(tally.total);
      expect(() => Draft.get()).toThrow("Could not find Draft in context.");

      const { draft } = tally;
      expect(Draft.get()).toBe(draft);

      return [tally.total, draft];
    });

    expect(total.get(null)).toBe(true);
    expect(draft.get(null)).toBe(true);
  });

  it("will wait for a seat's async new() before the layers below and the call", async () => {
    let done!: () => void;
    class Session extends Model {
      user?: string = undefined;

      protected async new() {
        await new Promise<void>(resolve => (done = resolve));
        this.user = "ada";
      }
    }
    class Account extends Model {}

    const ran = vi.fn(() => Session.get().user);
    const call = walk(request(), ["account"], [Session, Account], ran);

    await new Promise(resolve => setTimeout(resolve));
    expect(ran).not.toHaveBeenCalled();

    done();
    expect(await call).toBe("ada");
  });

  it("will deny a call walking through a seat whose async new() rejects, unreported", async () => {
    class Denied extends Error { status = 403; }
    class Gate extends Model {
      protected async new() {
        throw new Denied("Not yours");
      }
    }
    const run = vi.fn();
    const failed = vi.fn();

    process.on("uncaughtException", failed);

    try {
      await expect(walk(request(), ["gate"], [undefined, Gate], run)).rejects.toBeInstanceOf(Denied);
      await new Promise(resolve => setTimeout(resolve));
    } finally {
      process.off("uncaughtException", failed);
    }

    expect(run).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
  });

  it.each(["key", "ttl"])("will throw for a seat that still declares %s", async name => {
    class Old extends Model {}
    Object.assign(Old, { [name]: () => "x" });

    await expect(walk(request(), ["old"], [undefined, Old], () => {})).rejects.toThrow(`Old.${name} was removed - a gate is built per request, and refuses by throwing from new().`);
  });

  it("will end a request's late nested call with it, on a path it walked before", async () => {
    class Tally extends Model {}
    const req = request();
    let late!: Promise<Tally>;

    await within(req, ["a", "b"], () => {
      late = new Promise(resolve => setTimeout(resolve)).then(() => within(req, ["a", "b"], () => Tally.get(), [undefined, undefined, Tally]));
    }, [undefined, undefined, Tally]);

    expect((await late).get(null)).toBe(true);
  });

  it("will report a seat's other errors as usual", async () => {
    class Tally extends Model {
      total = 0;
    }
    const caught = vi.fn();
    const stop = Model.on({ catch: (_error, kind) => void caught(kind) });

    try {
      await walk(request(), ["tally"], [undefined, Tally], async () => {
        const tally = Tally.get();

        tally.get(({ total }) => {
          if (total) throw new Error("effect");
        });
        tally.total = 1;
        await new Promise(resolve => setTimeout(resolve));
      });
    } finally {
      stop();
    }

    expect(caught).toHaveBeenCalledWith("effect");
  });

  it("will end a seat's layers below when it ends, seating afresh on the next walk", async () => {
    class Blog extends Model {}
    class Post extends Model {}
    const req = request();

    await within(req, [], async () => {
      const [blog, post] = await within(req, ["blog", "a"], () => [Blog.get(), Post.get()], [undefined, Blog, Post]);
      blog.set(null);

      expect(post.get(null)).toBe(true);

      const [again, fresh] = await within(req, ["blog", "a"], () => [Blog.get(), Post.get()], [undefined, Blog, Post]);
      expect(again).not.toBe(blog);
      expect(fresh).not.toBe(post);
    });
  });
});

describe("gates", () => {
  const tick = () => new Promise(resolve => setTimeout(resolve));

  class Denied extends Error { status = 401; }

  it("will run a function gate per call, its Models found by get() in the call and gone after", async () => {
    class Session extends Model { user = "ada"; }
    const gate = vi.fn(() => void Session.new());

    const first = await walk(request(), ["app"], [undefined, gate], () => Session.get());
    const second = await walk(request(), ["app", "inner"], [undefined, gate], () => Session.get());

    expect(gate).toHaveBeenCalledTimes(2);
    expect(first.user).toBe("ada");
    expect(second).not.toBe(first);
    expect(first.get(null)).toBe(true);
    await expect(walk(request(), ["app"], [], () => Session.get())).rejects.toThrow("Could not find Session in context.");
  });

  it("will wait for each Model a gate activates, even after an await or built bare and set", async () => {
    let done!: () => void;
    class Session extends Model {
      user?: string = undefined;
      protected async new() {
        await new Promise<void>(resolve => (done = resolve));
        this.user = "ada";
      }
    }
    class Tenant extends Model {}
    const run = vi.fn(() => [Session.get().user, Tenant.get()]);
    const call = walk(request(), [], [async () => {
      new Session().set();
      await tick();
      Tenant.new();
    }], run);

    await tick();
    await tick();
    expect(run).not.toHaveBeenCalled();

    done();
    expect(await call).toEqual(["ada", expect.any(Tenant)]);
  });

  it("will keep each call's Models apart", async () => {
    class Session extends Model { user = ""; }
    const gate = () => void Session.new({ user: Current.get().url.searchParams.get("user")! });

    const users = await Promise.all(["ada", "bob"].map(user => walk(request(`/?user=${user}`), [], [gate], async () => (await tick(), Session.get().user))));

    expect(users).toEqual(["ada", "bob"]);
  });

  it("will refuse a call whose gate throws", async () => {
    const run = vi.fn();

    await expect(walk(request(), [], [() => { throw new Denied("Sign in."); }], run)).rejects.toBeInstanceOf(Denied);
    expect(run).not.toHaveBeenCalled();
  });

  it("will refuse a call when a Model the gate activates fails its new(), unreported", async () => {
    class Session extends Model {
      protected async new() {
        await tick();
        throw new Denied("Expired.");
      }
    }
    let built!: Session;
    const run = vi.fn();
    const failed = vi.fn();

    process.on("uncaughtException", failed);

    try {
      await expect(walk(request(), ["app"], [undefined, () => void (built = Session.new())], run)).rejects.toThrow("Expired.");
      await tick();
    } finally {
      process.off("uncaughtException", failed);
    }

    expect(run).not.toHaveBeenCalled();
    expect(built.get(null)).toBe(true);
    expect(failed).not.toHaveBeenCalled();
  });

  it("will refuse with the error of a Model that fails before the gate returns", async () => {
    class Session extends Model {
      protected async new() {
        throw new Denied("Expired.");
      }
    }
    const run = vi.fn();

    await expect(walk(request(), [], [async () => {
      Session.new();
      await tick();
    }], run)).rejects.toThrow("Expired.");
    expect(run).not.toHaveBeenCalled();
  });

  it("will take a Model activated in a captured Model's async new() as the call's own", async () => {
    class Profile extends Model { name = "ada"; }
    class Session extends Model {
      protected async new() {
        await tick();
        Profile.new();
      }
    }

    const profile = await walk(request(), [], [() => void Session.new()], () => Profile.get());

    expect(profile.name).toBe("ada");
    expect(profile.get(null)).toBe(true);
  });

  it("will not refuse a call for a Model its gate destroys", async () => {
    class Temp extends Model {}

    expect(await walk(request(), [], [() => void Temp.new().set(null)], () => "ok")).toBe("ok");
  });

  it("will end the seats below a gate before the Models it built", async () => {
    class Session extends Model {}
    class Panel extends Model {
      session = get(Session);

      protected new() {
        return () => void ended.push(this.session.get(null));
      }
    }
    const ended: boolean[] = [];

    await walk(request(), ["admin", "panel"], [undefined, () => void Session.new(), Panel], () => Panel.get());

    expect(ended).toEqual([false]);
  });

  it("will end each call's gate layer with it, overlapping calls keeping their own", async () => {
    class Session extends Model { user = "ada"; }
    const gate = () => void Session.new();
    let release!: () => void;
    const held = new Promise<void>(resolve => (release = resolve));

    await walk(request(), [], [], () => {});
    const before = count(Context.root);
    const slow = walk(request(), ["app"], [undefined, gate], async () => (await held, Session.get()));
    const quick = await walk(request(), ["app"], [undefined, gate], () => Session.get());

    release();
    expect(await slow).not.toBe(quick);
    expect(quick.get(null)).toBe(true);
    expect(count(Context.root)).toBe(before);
  });

  it("will report a Model's failed new() outside a gate as usual", async () => {
    class Late extends Model {
      protected async new() {
        throw new Error("late");
      }
    }
    const escaped: unknown[] = [];
    const queue = globalThis.queueMicrotask;
    const spy = vi.spyOn(globalThis, "queueMicrotask").mockImplementation(task => queue(() => {
      try {
        task();
      } catch (error) {
        escaped.push(error);
      }
    }));

    try {
      await walk(request(), [], [() => {}], () => void Late.new());
      await tick();
    } finally {
      spy.mockRestore();
    }

    expect(escaped).toEqual([new Error("late")]);
  });

  it("will run an inner gate with the outer gate's Models in reach, and seats below it per call", async () => {
    class Session extends Model { user = "ada"; }
    class Admin extends Model {
      protected new() {
        if (Session.get().user !== "ada") throw new Denied("Admins only.");
      }
    }
    class Panel extends Model {}

    const [admin, panel] = await walk(request(), ["admin", "panel"], [() => void Session.new(), () => void Admin.new(), Panel], () => [Admin.get(), Panel.get()]);

    expect(admin).toBeInstanceOf(Admin);
    expect(panel.get(null)).toBe(true);
  });
});

describe("Current", () => {
  it("will read the request in progress", async () => {
    const seen = await within(request("/tally?x=1", "a=1; b=x%20y"), ["tally"], () => {
      const { url, cookies, request } = Current.get();
      return { path: url.pathname, query: url.searchParams.get("x"), cookies, method: request.headers.get("cookie") };
    });

    expect(seen).toEqual({ path: "/tally", query: "1", cookies: { a: "1", b: "x y" }, method: "a=1; b=x%20y" });
  });

  it("will read no cookies from a request without them", async () => {
    expect(await within(new Request("http://localhost/"), [], () => Current.get().cookies)).toEqual({});
  });

  it("will read the bindings given its request, else none", async () => {
    const req = request("/");
    const env = { DB: "db" };

    bind(req, env);

    expect(await within(req, [], () => Current.get().env)).toBe(env);
    expect(await call([], () => Current.get().env)).toEqual({});
  });

  it("will refuse writes", async () => {
    await call([], () => {
      const current = Current.get() as any;
      expect(() => { current.env = {}; }).toThrow("Current is read-only.");
      expect(() => { current.request = {}; }).toThrow("Current is read-only.");
      expect(() => { current.url = {}; }).toThrow("Current is read-only.");
      expect(() => { current.cookies = {}; }).toThrow("Current is read-only.");
      expect(() => { current.params = {}; }).toThrow("Current is read-only.");
      expect(() => { current.ctx = {}; }).toThrow("Current is read-only.");
      expect(() => { current.next = () => {}; }).toThrow("Current is read-only.");
    });
  });
  it("will gather headers for the reply", async () => {
    const req = new Request("https://example.com/");

    expect(headersOf(req)).toBeUndefined();

    await within(req, [], () => {
      const current = Current.get();

      current.setHeader("cache-control", "no-store");
      current.setHeader("cache-control", "private");
      current.setHeader("Set-Cookie", "raw=1");
      current.setHeader("set-cookie", "raw=2");
    });

    const headers = headersOf(req)!;

    expect(headers.get("cache-control")).toBe("private");
    expect(headers.getSetCookie()).toEqual(["raw=1", "raw=2"]);
  });
});

describe("layer", () => {
  const ok = async () => new Response("below");
  const open = (run: () => unknown, below?: () => Promise<Response>, req = request()) => within(req, [], () => layer(run, below));
  const tick = () => new Promise(resolve => setTimeout(resolve));
  let error: ReturnType<typeof vi.spyOn>;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    error = vi.spyOn(console, "error").mockImplementation(() => {});
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    error.mockRestore();
    warn.mockRestore();
  });

  it("will throw outside a request", () => {
    expect(() => layer(() => {})).toThrow("Server Model resolves only within a request.");
  });

  it("will pass a gate that finishes, and answer one that returns a Response", async () => {
    expect(await (await open(() => {}, ok)).text()).toBe("below");
    expect(await (await open(() => new Response("gate"), ok)).text()).toBe("gate");
  });

  it("will refuse when a gate returns anything else, or its fetch handler does", async () => {
    class Session extends Model {}

    const results: [unknown, string][] = [
      [true, "true"],
      [false, "false"],
      [null, "null"],
      [0, "a number"],
      ["secret", "a string"],
      [Session.new(), "an instance of Session"],
      [Object.create(null), "an instance of Object"],
      [() => false, "false"],
    ];

    for (const [result, called] of results) {
      const below = vi.fn(ok);
      const isStaff = async () => result;

      expect((await open(isStaff, below)).status).toBe(500);
      expect(below).not.toHaveBeenCalled();
      expect(error).toHaveBeenLastCalledWith(new TypeError(`The gate isStaff returned ${called}. Throw to refuse, or return nothing to pass.`));
    }
  });

  it("will refuse for an unnamed gate too", async () => {
    expect((await open((() => () => false)(), ok)).status).toBe(500);
    expect(error).toHaveBeenLastCalledWith(new TypeError("The gate in this layer returned false. Throw to refuse, or return nothing to pass."));
  });

  it("will refuse in place of the reply next() gave when a gate then returns anything else", async () => {
    const res = await open(async () => {
      await Current.get().next();
      return false;
    }, ok);

    expect([res.status, await res.text()]).toEqual([500, '{"message":"Internal error."}']);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("will answer a route's value by the body rule, nothing as 204", async () => {
    expect(await (await open(() => ({ a: 1 }))).json()).toEqual({ a: 1 });
    expect(await (await open(() => 404)).json()).toBe(404);
    expect((await open(() => {})).status).toBe(204);
  });

  it("will call a returned function as a fetch handler with the request, env and ctx", async () => {
    const req = request("/x");
    const env = { KEY: "k" };
    const handler = vi.fn(async () => "handled");

    bind(req, env);

    const res = await open(() => handler, undefined, req);

    expect(await res.text()).toBe("handled");
    expect(handler).toHaveBeenCalledWith(expect.any(Request), env, expect.objectContaining({ props: {} }));
    expect(await (await open(() => () => {})).status).toBe(204);
    expect(await (await open(() => () => {}, ok)).text()).toBe("below");
    expect((await open(() => () => () => {})).status).toBe(500);
    expect(error).toHaveBeenCalledWith(new TypeError("A fetch handler returned a function - return a Response."));
  });

  it("will hand an unbound request's fetch handler an empty env", async () => {
    expect(await (await open(() => (_: Request, env: unknown) => Response.json(env))).json()).toEqual({});
  });

  it("will answer a refusal's HttpError status, a Redirect's location, anything else a logged 500", async () => {
    const denied = await open(() => { throw new Forbidden("No."); }, ok);
    const moved = await open(() => { throw new Redirect("/login"); }, ok);
    const broken = await open(() => { throw new Error("boom"); }, ok);

    expect([denied.status, await denied.json()]).toEqual([403, { message: "No." }]);
    expect([moved.status, moved.headers.get("location")]).toEqual([302, "/login"]);
    expect(broken.status).toBe(500);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("will show a 500's message with dev", async () => {
    const broken = await within(request(), [], () => layer(() => { throw new Error("boom"); }, undefined, { dev: true }));

    expect([broken.status, await broken.json()]).toEqual([500, { message: "boom" }]);
  });

  it("will refuse with the error of a Model the gate activates", async () => {
    class Session extends Model {
      async new() {
        throw new Forbidden("Expired.");
      }
    }

    const below = vi.fn(ok);
    const res = await open(() => void Session.new(), below);

    expect(res.status).toBe(403);
    expect(below).not.toHaveBeenCalled();
  });

  it("will give params to the layer that has them, and none in a call", async () => {
    const seen: unknown[] = [];

    await within(request(), [], () =>
      layer(() => void seen.push(Current.get().params), () => layer(() => void seen.push(Current.get().params), undefined, { params: { id: "7" } }), { params: { org: "a" } }));

    expect(seen).toEqual([{ org: "a" }, { id: "7" }]);
    expect(await call([], () => Current.get().params)).toEqual({});
  });

  it("will keep a gate's Models in reach below it until the request ends", async () => {
    class Session extends Model { user = "ada"; }
    let session!: Session;

    const res = await open(() => void (session = Session.new()), () => layer(() => Session.get().user));

    expect(await res.text()).toBe("ada");
    expect(session.get(null)).toBe(true);
  });

  it("will join headers and cookies a layer sets to its reply, one cookie once", async () => {
    class Session extends Cookies { id?: string = undefined; }
    const req = request();

    const res = await open(async () => {
      const { next, setHeader } = Current.get();

      setHeader("x-gate", "1");
      Session.set({ id: "a" });

      const reply = await next();

      expect(reply.headers.get("x-route")).toBe("1");
      expect(reply.headers.getSetCookie()).toEqual(["id=b; Path=/; HttpOnly; SameSite=Lax"]);

      Session.set({ id: "c" });
    }, () => layer(() => {
      Current.get().setHeader("x-route", "1");
      Session.set({ id: "b" });
    }), req);

    expect(res.headers.get("x-gate")).toBe("1");
    expect(res.headers.get("x-route")).toBe("1");
    expect(res.headers.getSetCookie()).toEqual(["id=b; Path=/; HttpOnly; SameSite=Lax", "id=c; Path=/; HttpOnly; SameSite=Lax"]);
  });

  describe("next", () => {
    it("will wait for the gate's Models, run below once and resolve its reply", async () => {
      let ready!: () => void;
      const order: string[] = [];

      class Session extends Model {
        async new() {
          await new Promise<void>(resolve => (ready = resolve));
          order.push("ready");
        }
      }

      const pending = open(async () => {
        Session.new();
        const reply = await Current.get().next();
        order.push("passed");
        return reply;
      }, async () => {
        order.push("below");
        return new Response("below");
      });

      await tick();
      expect(order).toEqual([]);
      ready();

      expect(await (await pending).text()).toBe("below");
      expect(order).toEqual(["ready", "below", "passed"]);
    });

    it("will refuse when a gate's Model fails, even with next() unreturned", async () => {
      class Session extends Model {
        async new() {
          throw new Forbidden("Expired.");
        }
      }

      const awaited = await open(async () => {
        Session.new();
        await Current.get().next();
      }, ok);

      const loose = await open(() => {
        Session.new();
        void Current.get().next();
      }, ok);

      expect(awaited.status).toBe(403);
      expect(loose.status).toBe(403);
    });

    it("will resolve a throw below as its error reply", async () => {
      const gate = async () => new Response(String((await Current.get().next()).status));

      expect(await (await open(gate, async () => { throw new Forbidden("No."); })).text()).toBe("403");
      expect(await (await open(gate, () => { throw new Forbidden("No."); })).text()).toBe("403");
    });

    it("will throw a second time, in a route and in a call, but not when read", async () => {
      const res = await open(async () => {
        const { next } = Current.get();
        await next();
        expect(() => next()).toThrow("next() runs once per gate.");
      }, ok);

      expect(await res.text()).toBe("below");
      await open(() => expect(() => Current.get().next()).toThrow("next() runs only in a gate"));
      await call([], () => expect(() => Current.get().next()).toThrow("next() runs only in a gate"));
    });

    it("will cancel the body of a reply it discards", async () => {
      const cancel = vi.fn();

      await open(async () => {
        await Current.get().next();
        return new Response("swapped");
      }, async () => new Response(new ReadableStream({ cancel })));

      expect(cancel).toHaveBeenCalled();
    });

    it("will keep a reply's body its own reply still reads", async () => {
      async function* upper(body: ReadableStream<Uint8Array>) {
        const reader = body.getReader();
        for (let read = await reader.read(); !read.done; read = await reader.read()) yield new TextDecoder().decode(read.value).toUpperCase();
      }

      const res = await open(async () => {
        const reply = await Current.get().next();
        await Current.get().send(200, upper(reply.body!));
      }, ok);

      expect(await res.text()).toBe("BELOW");
    });

    it("will keep a gate's cookie from before next on a reply it swaps, under a newer one below", async () => {
      class Session extends Cookies { id?: string = undefined; }

      const gate = (swap: boolean) => async () => {
        Session.set({ id: "gate" });
        const reply = await Current.get().next();
        return swap ? new Response("swapped") : reply;
      };
      const below = () => layer(() => Session.set({ id: "below" }));

      expect((await open(gate(true), below)).headers.getSetCookie()).toEqual(["id=gate; Path=/; HttpOnly; SameSite=Lax"]);
      expect((await open(gate(false), below)).headers.getSetCookie()).toEqual(["id=below; Path=/; HttpOnly; SameSite=Lax"]);

      const rewrapped = async () => {
        Session.set({ id: "gate" });
        const reply = await Current.get().next();
        return new Response(reply.body, reply);
      };

      expect((await open(rewrapped, below)).headers.getSetCookie()).toEqual(["id=below; Path=/; HttpOnly; SameSite=Lax"]);
    });

    it("will cancel a reply below that arrives after the gate answered", async () => {
      const cancel = vi.fn();
      let arrive!: () => void;

      const res = await open(async () => {
        void Current.get().next();
        await Current.get().send("early");
      }, async () => {
        await new Promise<void>(resolve => (arrive = resolve));
        return new Response(new ReadableStream({ cancel }));
      });

      expect(await res.text()).toBe("early");
      arrive();
      await tick();
      expect(cancel).toHaveBeenCalled();
    });
  });

  describe("send", () => {
    it("will decide the reply, resolving once it has left, with after-work through ctx.waitUntil", async () => {
      const req = request();
      const order: string[] = [];
      const waitUntil = vi.fn();
      let work!: Promise<void>;

      bind(req, {}, { waitUntil });

      const res = await open(() => {
        work = (async () => {
          await Current.get().send(201, { ok: true });
          order.push("after");
          Current.get().ctx;
        })();
      }, undefined, req);

      expect(res.status).toBe(201);
      expect(await res.json()).toEqual({ ok: true });
      await work;
      expect(order).toEqual(["after"]);
      expect(waitUntil).toHaveBeenCalledTimes(1);
    });

    it("will throw twice, from a call, or for a function; setHeader after it throws", async () => {
      await open(async () => {
        const { send, setHeader } = Current.get();

        await expect(send(() => {})).rejects.toThrow("Cannot send a function");
        void send("one");
        await expect(send("two")).rejects.toThrow("This reply is already decided.");
        await tick();
        await expect(send("three")).rejects.toThrow("This reply is already decided.");
        expect(() => setHeader("x", "1")).toThrow("Cannot set x - this reply is already decided.");
      });

      await call([], async () => {
        await expect(Current.get().send()).rejects.toThrow("send() belongs to a gate or route");
      });
    });

    it("will build nothing and leave no rejection unhandled when the gate's Models fail", async () => {
      class Session extends Model {
        async new() {
          throw new Forbidden("Expired.");
        }
      }

      const stream = new ReadableStream();
      const awaited = await open(async () => {
        Session.new();
        await Current.get().send(200, stream);
      });
      const loose = await open(() => {
        Session.new();
        void Current.send(200);
      });

      expect([awaited.status, loose.status]).toEqual([403, 403]);
      expect(stream.locked).toBe(false);
    });

    it("will refuse with what an unawaited send throws, and log a second one", async () => {
      const res = await open(() => {
        void Current.send(200, new Map());
      });

      await open(() => {
        void Current.send("one");
        void Current.send("two");
      });

      const awaited = await open(() => Current.send(200, new Map()));
      const gated = await within(request(), ["a"], () => "called", [() => void Current.send(200, new Map())], () => "refused");

      await tick();
      expect([res.status, awaited.status, gated]).toEqual([500, 500, "refused"]);
      expect(error.mock.calls.filter((call: unknown[]) => call[0] instanceof TypeError)).toHaveLength(2);
      expect(error).toHaveBeenCalledWith(new Error("This reply is already decided."));
    });

    it("will hold the request while a next() left running is still below", async () => {
      class Session extends Model {}
      let session!: Session;
      let finish!: () => void;
      let alive: boolean | undefined;

      const res = await open(async () => {
        session = Session.new();
        void Current.get().next();
        await Current.get().send(200);
      }, async () => {
        await new Promise<void>(resolve => (finish = resolve));
        alive = !session.get(null);
        return new Response("late");
      });

      expect(res.status).toBe(200);
      await tick();
      finish();
      await tick();
      expect(alive).toBe(true);
      expect(session.get(null)).toBe(true);
    });

    it("will throw when another answer lands while it waits for the gate's Models", async () => {
      let ready!: () => void;

      class Session extends Model {
        async new() {
          await new Promise<void>(resolve => (ready = resolve));
        }
      }

      let late!: Promise<void>;

      const res = await open(async () => {
        Session.new();
        late = Current.get().send("late");
        throw new Forbidden("No.");
      });

      ready();
      expect(res.status).toBe(403);
      await expect(late).rejects.toThrow("This reply is already decided.");
    });

    it("will answer a send left unawaited once the gate's Models are ready", async () => {
      class Session extends Model {
        async new() {
          await tick();
        }
      }

      const res = await open(() => {
        Session.new();
        void Current.get().send("sent");
      }, ok);

      expect(await res.text()).toBe("sent");
    });

    it("will discard a Response returned while an unawaited send waits for Models", async () => {
      class Session extends Model {
        async new() {
          await tick();
        }
      }

      const cancel = vi.fn();
      const res = await open(() => {
        Session.new();
        void Current.get().send("sent");
        return new Response(new ReadableStream({ cancel }));
      });

      expect(await res.text()).toBe("sent");
      await tick();
      expect(cancel).toHaveBeenCalled();
    });

    class Slow extends Model {
      async new() {
        await tick();
      }
    }

    it("will cancel the body of a Response returned after the reply was decided", async () => {
      const cancel = vi.fn();
      const res = await open(() => {
        void Current.send("sent");
        return new Response(new ReadableStream({ cancel }));
      }, ok);

      expect(await res.text()).toBe("sent");
      await tick();
      expect(cancel).toHaveBeenCalledTimes(1);
    });

    it("will run nothing below a gate that sends unawaited", async () => {
      const below = vi.fn(ok);
      const res = await open(() => void Current.send(401), below);
      const waited = await open(() => {
        Slow.new();
        void Current.send(401);
      }, below);

      await tick();
      expect([res.status, waited.status]).toEqual([401, 401]);
      expect(below).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    });

    it.each<[string, () => unknown, number, boolean?]>([
      ["a handler, its Model made in the gate", () => { Slow.new(); return () => void Current.send(401); }, 401],
      ["a handler, its Model made there", () => () => { Slow.new(); void Current.send(401); }, 401],
      ["a handler returning a Response", () => () => { Slow.new(); void Current.send(401); return ok(); }, 401],
      ["a gate returning a handler", () => { Slow.new(); void Current.send(401); return () => ok(); }, 401],
      ["a gate after an await", async () => { Slow.new(); await tick(); void Current.send(401); }, 401],
      ["a gate, its body refused", () => { Slow.new(); void Current.send(204, "body"); }, 500, true],
      ["a handler, its body refused", () => () => { Slow.new(); void Current.send(204, "body"); }, 500, true],
      ["a gate that calls next() after it", () => { void Current.send(401); return Current.get().next(); }, 401, true],
    ])("will run nothing below a send left unawaited in %s", async (_, gate, status, logs) => {
      const below = vi.fn(ok);

      for (const gates of [[gate], [gate, () => {}], [() => {}, gate]]) {
        const [outer, inner] = gates;
        const res = await open(outer, inner ? () => layer(inner, async () => below()) : async () => below());

        await tick();
        expect(res.status).toBe(status);
      }

      expect(below).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledTimes(logs ? 3 : 0);
    });

    it("will send through the static", async () => {
      expect(await (await open(() => void Current.send("static"))).text()).toBe("static");
    });

    it("will warn of a value returned after the reply, and log a throw in after-work", async () => {
      await open(async () => {
        await Current.get().send();
        return "ignored";
      });

      await open(async () => {
        await Current.get().send();
        throw new Error("after");
      });

      await tick();
      expect(warn).toHaveBeenCalledWith("A value returned after the reply was decided is ignored.");
      expect(error).toHaveBeenCalledWith(new Error("after"));
    });

    it("will resolve when the client aborts", async () => {
      const aborted = new AbortController();
      const req = new Request("http://localhost/", { signal: aborted.signal });
      let sent!: Promise<void>;
      let hold!: () => void;

      const done = within(req, [], async () => {
        await layer(() => void (sent = Current.get().send("x")));
        await new Promise<void>(resolve => (hold = resolve));
        return new Response();
      });

      await tick();
      aborted.abort();
      await sent;
      hold();
      await done;

      const gone = new AbortController();
      gone.abort();
      await within(new Request("http://localhost/", { signal: gone.signal }), [], () => layer(() => Current.send()));
    });

    it("will drop a cookie set after the reply left, warning", async () => {
      class Session extends Cookies { id?: string = undefined; }

      await open(async () => {
        Session.get();
        await Current.get().send();
        Session.set({ id: "late" });
      });

      await tick();
      expect(warn).toHaveBeenCalledWith("Cookies set with no reply left to carry them were dropped.");
    });
  });

  describe("background", () => {
    class Session extends Model { user = "ada"; }

    it("will keep a call's scope open until its tasks settle, one handing over another", async () => {
      const req = request();
      const waitUntil = vi.fn();
      const seen: unknown[] = [];
      let session!: Session;

      bind(req, {}, { waitUntil });

      const reply = await walk(req, ["a"], [undefined, Session], () => {
        const { background, ctx } = Current.get();

        session = Session.get();
        background(tick().then(async () => {
          seen.push(Session.get() === session, session.get(null));
          ctx.waitUntil(tick().then(() => seen.push(session.get(null))));
        }));

        return "reply";
      });

      expect([reply, ...seen]).toEqual(["reply"]);
      await waitUntil.mock.calls[0][0];
      expect(waitUntil).toHaveBeenCalledTimes(2);
      expect(session.get(null)).toBe(false);
      await waitUntil.mock.calls[1][0];
      await tick();
      expect(seen).toEqual([true, false, false]);
      expect(session.get(null)).toBe(true);
    });

    it("will log a rejection, run a thenable once, and take work once the scope has closed", async () => {
      const then = vi.fn((done: () => void) => done());
      let current!: Current;
      let late!: Promise<void>;

      await call([], () => {
        current = Current.get();
        current.background(Promise.reject(new Error("late")));
        current.background({ then } as unknown as Promise<void>);
        late = tick().then(tick).then(() => current.background(Promise.reject(new Error("later"))));
      });

      await late;
      await tick();
      expect(then).toHaveBeenCalledTimes(1);
      expect(error.mock.calls).toEqual([["waitUntil:", new Error("late")], ["waitUntil:", new Error("later")]]);
    });

    it("will throw for a function", async () => {
      await call([], () => {
        expect(() => Current.get().background((async () => {}) as never)).toThrow("Background work is a promise already started");
      });
    });
  });

  describe("stream", () => {
    it("will hold the request until its body closes, each pull in the request's scope", async () => {
      class Session extends Model { user = "ada"; }
      let session!: Session;

      async function* lines() {
        yield Session.get().user;
        yield "!";
      }

      const res = await open(() => {
        session = Session.new();
        return lines();
      });

      await tick();
      expect(session.get(null)).toBe(false);
      expect(await res.text()).toBe("ada!");
      expect(session.get(null)).toBe(true);
    });

    it("will read and stop its source in the async context it was sent in", async () => {
      class Session extends Model {}

      const outer = new AsyncLocalStorage<string>();
      const seen: unknown[] = [];

      async function* lines() {
        try {
          seen.push(outer.getStore());
          yield "a";
          seen.push(outer.getStore());
          yield "b";
        } finally {
          seen.push(outer.getStore());
        }
      }

      const returned = await outer.run("returned", () => open(() => {
        Session.new().set(null, () => void seen.push(outer.getStore()));
        return lines();
      }));
      const sent = await outer.run("sent", () => open(() => Current.get().send(lines())));
      const reader = sent.body!.getReader();

      expect(await returned.text()).toBe("ab");
      await reader.read();
      await reader.cancel();
      expect(seen).toEqual(["returned", "returned", "returned", "returned", "sent", "sent"]);
    });

    describe("in a database session", () => {
      const SESSION = Symbol.for("@expressive/orm.session");
      const flags = globalThis as { [SESSION]?: () => unknown };
      const read = (reply: Response) => {
        if (reply.url) return;

        const reader = reply.body!.getReader();
        return { next: () => reader.read(), stop: (reason?: unknown) => reader.cancel(reason) };
      };

      beforeEach(() => void (flags[SESSION] = () => read));
      afterEach(() => void delete flags[SESSION]);

      it("will read and stop a Response's own body in the scope and async context it was returned in", async () => {
        class Session extends Model { user = "ada"; }

        const outer = new AsyncLocalStorage<string>();
        const ended = vi.fn();
        const encoder = new TextEncoder();
        const see = () => encoder.encode(`${outer.getStore()} ${Session.get().user};`);
        const body = (type?: "bytes") => new ReadableStream({
          type: type as undefined,
          async pull(controller) {
            await null;
            controller.enqueue(see());
            controller.close();
          },
        });

        const gate = (run: () => unknown) => open(() => void Session.new().set(null, ended), () => layer(run));
        const reply = (type?: "bytes") => new Response(body(type), { status: 201, statusText: "Made", headers: { "x-own": "1" } });

        const routes: (() => unknown)[] = [() => reply(), () => reply("bytes"), () => () => reply(), () => Current.get().send(reply())];

        for (const route of routes) {
          const res = await outer.run("here", () => gate(route));

          expect([res.status, res.statusText, res.headers.get("x-own")]).toEqual([201, "Made", "1"]);
          expect(ended).not.toHaveBeenCalled();
          expect(await res.text()).toBe("here ada;");
          await vi.waitFor(() => expect(ended).toHaveBeenCalledTimes(1));
          ended.mockClear();
        }

        const stopped: unknown[] = [];
        const cancelled = await outer.run("here", () => gate(() => new Response(new ReadableStream({ cancel: reason => void stopped.push(outer.getStore(), Session.get().user, reason) }))));

        await cancelled.body!.cancel("left");
        expect(stopped).toEqual(["here", "ada", "left"]);
        await vi.waitFor(() => expect(ended).toHaveBeenCalledTimes(1));
      });

      it("will wrap a Response's body once, and leave one without a body or outside a session as it is", async () => {
        const empty = new Response(null, { status: 204 });
        const own = new Response("own");
        let below!: Response;

        const res = await open(async () => {
          below = await Current.get().next();
          return new Response(below.body, { headers: { "x-gate": "1" } });
        }, () => layer(() => new Response("text")));

        expect(res.body).toBe(below.body);
        expect([await res.text(), res.headers.get("x-gate")]).toEqual(["text", "1"]);
        expect(await open(() => empty)).toBe(empty);


        const fetched = Object.defineProperty(new Response("x"), "url", { value: "http://x/" });

        expect(await open(() => fetched)).toBe(fetched);

        flags[SESSION] = () => undefined;
        expect(await open(() => own)).toBe(own);
      });

      it("will stop a body below once the one sent over it ends, and then release", async () => {
        class Session extends Model {}

        const cancel = vi.fn();
        const own = () => new Response(new ReadableStream({ cancel }));
        const generated = () => new ReadableStream({ cancel });

        for (const route of [own, generated]) {
          const ended = vi.fn();
          const res = await open(async () => {
            Session.new().set(null, ended);
            await Current.get().next();
            await Current.get().send((async function* () { yield "over"; })());
          }, () => layer(route));

          expect(cancel).not.toHaveBeenCalled();
          expect(await res.text()).toBe("over");
          await vi.waitFor(() => expect([cancel.mock.calls.length, ended.mock.calls.length]).toEqual([1, 1]));
          cancel.mockClear();
        }
      });
    });

    it("will release on cancel, and abort the body and log a throw mid-stream", async () => {
      class Session extends Model {}
      let session!: Session;

      async function* broken() {
        yield "a";
        throw new Error("mid");
      }

      const cancelled = await open(() => {
        session = Session.new();
        return new ReadableStream({ pull: controller => controller.enqueue(new Uint8Array([1])) });
      });

      await cancelled.body!.cancel();
      expect(session.get(null)).toBe(true);

      const failed = await open(() => broken());

      await expect(failed.text()).rejects.toThrow("mid");
      expect(error).toHaveBeenCalledWith(new Error("mid"));
    });

    it.each([true, false])("will release once and stop the source in scope when cancelled mid-pull", async settles => {
      class Session extends Model {}
      let session!: Session;
      let resume!: () => void;
      let stopped: unknown;

      const source = {
        [Symbol.asyncIterator]: () => ({
          next: () => new Promise<IteratorResult<string>>((resolve, reject) => (resume = () => (settles ? resolve({ done: false, value: "x" }) : reject(new Error("gone"))))),
          return: async () => ((stopped = Session.get()), { done: true as const, value: undefined }),
        }),
      };

      const res = await open(() => {
        session = Session.new();
        return source;
      });

      const reader = res.body!.getReader();
      const read = reader.read();

      await tick();
      await reader.cancel();
      resume();
      await read;
      await tick();

      expect(stopped).toBe(session);
      expect(session.get(null)).toBe(true);
      expect(error).not.toHaveBeenCalled();
    });

    it("will release a generator cancelled mid-pull after its finally, logging nothing", async () => {
      class Session extends Model {}
      let session!: Session;
      let resume!: () => void;
      let closing: boolean | undefined;

      async function* lines() {
        try {
          await new Promise<void>(resolve => (resume = resolve));
          yield "x";
        } finally {
          closing = !session.get(null);
        }
      }

      const res = await open(() => {
        session = Session.new();
        return lines();
      });

      const reader = res.body!.getReader();
      const read = reader.read();

      await tick();
      const cancelled = reader.cancel();
      resume();
      await Promise.all([read, cancelled]);
      await tick();

      expect(closing).toBe(true);
      expect(session.get(null)).toBe(true);
      expect(error).not.toHaveBeenCalled();
    });

    it("will stream bytes sent from a gate", async () => {
      const res = await open(async () => {
        await Current.get().send(new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("hi"));
            controller.close();
          },
        }));
      });

      expect(await res.text()).toBe("hi");
    });
  });

  describe("body", () => {
    it("will read the body in a layer, capped, and refuse it in a call", async () => {
      const req = () => new Request("http://localhost/", { method: "POST", body: '{"a":1}', headers: { "content-type": "application/json" } });

      expect(await (await within(req(), [], () => layer(() => Current.get().json()))).json()).toEqual({ a: 1 });
      expect(await (await within(req(), [], () => layer(() => Current.get().text()))).text()).toBe('{"a":1}');

      await within(req(), [], async () => {
        const { json, text } = Current.get();

        expect(() => json()).toThrow("json() belongs to a gate or route");
        expect(() => text()).toThrow("text() belongs to a gate or route");
      });
    });

    it("will read through one cache the request and the call's arguments share", async () => {
      const origin = new Request("http://localhost/", { method: "POST", body: "[1]", headers: { "content-type": "application/json" } });

      await within(origin, [], () =>
        layer(async () => {
          expect(await Current.get().request.text()).toBe("[1]");
          expect(await Current.get().json()).toEqual([1]);
        }, async () => new Response(await Current.get().request.text())));
    });
  });

  describe("ctx", () => {
    it("will fill what the host lacks with stand-ins", async () => {
      const req = request();
      const pass = vi.fn();

      bind(req, {}, { passThroughOnException: pass, props: { a: 1 } });

      const ctx = await within(req, [], () => Current.get().ctx);

      ctx.passThroughOnException();
      ctx.waitUntil(Promise.reject(new Error("late")));
      await tick();

      expect(pass).toHaveBeenCalled();
      expect(ctx.props).toEqual({ a: 1 });
      expect(error).toHaveBeenCalledWith("waitUntil:", new Error("late"));

      const bare = await call([], () => Current.get().ctx);

      bare.passThroughOnException();
      expect(bare.props).toEqual({});
    });
  });

  describe("call gates", () => {
    it("will wrap a call with next, resolving its reply", async () => {
      const gate = vi.fn(async () => {
        const reply = (await Current.get().next()) as unknown as string;
        expect(reply).toBe("called");
      });

      expect(await walk(request(), ["app"], [undefined, gate], () => "called")).toBe("called");
    });

    it("will answer a call from its gate, the call unrun", async () => {
      const run = vi.fn();
      const res = await walk(request(), ["app"], [undefined, () => new Response("gate")], run) as unknown as Response;

      expect(await res.text()).toBe("gate");
      expect(run).not.toHaveBeenCalled();
    });

    it("will refuse a call when its gate returns anything unexpected, naming the path it guards or its module", async () => {
      const run = vi.fn();
      const fail = (error: unknown) => (error as Error).message;
      const sr = () => false;
      const reply = (gate: () => unknown) => within(request(), ["admin", "7"], run, [undefined, undefined, gate as () => void], fail);

      expect(await reply(sr)).toBe("The gate for /admin/7 returned false. Throw to refuse, or return nothing to pass.");
      expect(await reply(Object.defineProperty(() => true, "name", { value: "app/_index.ts" }))).toBe("The gate app/_index.ts returned true. Throw to refuse, or return nothing to pass.");
      expect(run).not.toHaveBeenCalled();
    });

    it("will reply a seat's or gate's refusal through fail", async () => {
      class Locked extends Model {
        protected new() {
          throw new Forbidden("Locked.");
        }
      }

      const fail = (error: unknown) => (error as Error).message;

      expect(await within(request(), ["a"], () => "ok", [undefined, Locked], fail)).toBe("Locked.");
      expect(await within(request(), ["a"], () => "ok", [() => { throw new Forbidden("Gate."); }], fail)).toBe("Gate.");
    });

    it("will hold a seat once for the calls one request runs", async () => {
      class Tally extends Model {}
      const req = request();

      let first!: Tally;
      let second!: Tally;

      await within(req, [], () =>
        layer(async () => {
          first = await within(req, ["t"], () => Tally.get(), [undefined, Tally]);
          second = await within(req, ["t"], () => Tally.get(), [undefined, Tally]);
        }));

      expect(first).toBe(second);
      expect(first.get(null)).toBe(true);
    });

    it("will share the request's scope with a call it runs", async () => {
      const req = request();

      await within(req, [], () =>
        layer(async () => {
          const outer = Current.get().request;
          expect(await within(req, [], () => Current.get().request)).toBe(outer);
        }));
    });
  });
});

describe("another copy of mvc", () => {
  const COPIES = Symbol.for("@expressive/mvc");
  const listed = Reflect.get(globalThis, COPIES);
  const loaded = async () => (vi.resetModules(), (await import("@expressive/mvc")).Model);
  const run = vi.fn(() => "ran");

  beforeEach(() => void Reflect.set(globalThis, COPIES, [Model]));
  afterEach(() => {
    Reflect.set(globalThis, COPIES, listed);
    run.mockClear();
  });

  it.each([["class", class Own extends Model {}], ["function", () => {}]])("will refuse below a %s gate once it has made a Model", async (_, gate) => {
    const Other = await loaded();

    expect(await within(new Request("http://x"), [], run, [gate])).toBe("ran");

    new (class extends Other {})().set(null);

    await expect(within(new Request("http://x"), [], run, [gate])).rejects.toThrow("npm ls @expressive/mvc");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("will refuse a class gate of it by name, before it has made any", async () => {
    const Other = await loaded();
    class Session extends Other {}

    await expect(within(new Request("http://x"), [], run, [Session as unknown as Seat])).rejects.toThrow("The gate Session is a class that doesn't extend this server's Model.");
  });

  it("will refuse a route, and leave a call with no gate", async () => {
    const Other = await loaded();
    const route = vi.fn(() => void new (class extends Other {})().set(null));

    await expect(within(new Request("http://x"), [], () => layer(route))).resolves.toMatchObject({ status: 500 });
    expect(route).toHaveBeenCalledTimes(1);

    // Known from then on, it isn't run to be refused.
    await expect(within(new Request("http://x"), [], () => layer(route))).resolves.toMatchObject({ status: 500 });
    expect(route).toHaveBeenCalledTimes(1);
    expect(await within(new Request("http://x"), [], run)).toBe("ran");
  });
});
