// @vitest-environment happy-dom
// @vitest-environment-options { "url": "http://localhost/" }

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handler } from "./http/call";
import * as shared from "./client";

const { client } = shared;

interface Reply {
  body: unknown;
  status?: number;
  epoch?: string;
}

let call: ReturnType<typeof client>["call"];
let define: ReturnType<typeof client>["define"];

beforeEach(() => {
  ({ call, define } = client());
  history.replaceState(null, "", "/tally");
});

afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

function serve(...replies: Reply[]) {
  const fetch = vi.fn(async (_path: unknown, _init?: RequestInit) => {
    const { body, status = 200, epoch = "e1" } = replies.shift()!;

    return new Response(JSON.stringify(body), { status, headers: { "x-expressive-epoch": epoch, "content-type": status >= 400 ? "application/problem+json" : "application/json" } });
  });

  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("clientFor", () => {
  it("will have a base with a static client make the stand-in, sending to the class's own address", async () => {
    const { clientFor } = client();
    const fetch = serve({ body: "kept" });
    const Base = { client: vi.fn((link: shared.Link, send: shared.Send) => ({ ...link, send })) };
    const made = clientFor(Base, "/admin/notes", "UserNote") as ReturnType<typeof Base.client>;

    expect(Base.client.mock.calls[0]).toEqual([{ address: "/admin/notes/user-note", name: "UserNote" }, expect.any(Function)]);
    expect(await made.send({ op: "add" })).toBe("kept");
    expect(fetch).toHaveBeenCalledWith("/admin/notes/user-note", expect.objectContaining({ method: "POST", body: `[{"op":"add"}]` }));
    expect((clientFor(Base, "/", "Note") as typeof made).address).toBe("/note");
  });

  it("will send through the call given in place of its own", async () => {
    const { clientFor } = client();
    const through = vi.fn(async (..._args: unknown[]) => "filled");
    const send = clientFor({ client: (_: shared.Link, send: shared.Send) => send }, "/:id/notes", "Note", through) as shared.Send;

    expect(await send("hi")).toBe("filled");
    expect(through.mock.calls).toEqual([["/:id/notes", "note", ["hi"]]]);
  });

  it("will make a class from another's stand-in as its subclass, sending to its own address", async () => {
    const { clientFor } = client();
    const fetch = serve({ body: [{ id: 1 }] });
    const fixture = "../example/vendor/rpc-runtime.js";
    const { Table } = await import(/* @vite-ignore */ fixture);
    const A = clientFor(Table, "/notes", "A") as { new (): object; all(): Promise<object[]> };
    const B = clientFor(A, "/notes", "B") as typeof A;

    expect(B.prototype).toBeInstanceOf(A);
    expect(A.prototype).toBeInstanceOf(Table);
    expect((await B.all())[0]).toBeInstanceOf(B);
    expect(fetch).toHaveBeenCalledWith("/notes/b", expect.objectContaining({ body: "[{}]" }));
  });

  describe("fromServer", () => {
    const base = (fromServer?: (value: any) => unknown) => ({ client: ({ address }: shared.Link) => ({ address, fromServer }) });
    const tag = (value: unknown, ...at: string[]) => ({ $class: [value, ...at] });

    it("will make each instance a call returns, by the first address it knows", async () => {
      const { call, clientFor } = client();

      clientFor(base(value => ["made", value]), "/a", "Note");
      clientFor(base(), "/a", "Plain");
      serve({ body: { one: tag({ id: 1, inner: tag(2, "/a/note") }, "/gone/note", "/a/plain", "/a/note"), many: [tag(3, "/a/plain"), tag(4, "/gone/note")] } });

      expect(await call("/a", "all", [])).toEqual({ one: ["made", { id: 1, inner: ["made", 2] }], many: [3, 4] });
    });

    it("will wait for a promise it throws, then ask again", async () => {
      const { call, clientFor } = client();
      let ready = false;
      const make = vi.fn((value: unknown) => {
        if (!ready) throw Promise.resolve().then(() => void (ready = true));
        return ["made", value];
      });

      clientFor(base(make), "/a", "Note");
      serve({ body: [tag(1, "/a/note"), tag(2, "/a/note")] });

      expect(await call("/a", "all", [])).toEqual([["made", 1], ["made", 2]]);
      expect(make).toHaveBeenCalledTimes(3);
    });

    it("will give the value as it was sent if it keeps waiting, and ask anew in the next reply", async () => {
      const { call, clientFor } = client();
      const refuse = vi.fn(() => {
        throw Promise.reject(new Error("Sign in first."));
      });

      clientFor(base(refuse), "/a", "Note");
      clientFor(base(refuse), "/a", "Memo");
      serve({ body: [tag(1, "/a/note"), tag(2, "/a/memo")] }, { body: tag(3, "/a/note") });

      expect(await call("/a", "all", [])).toEqual([1, 2]);
      expect(refuse).toHaveBeenCalledTimes(2);

      refuse.mockImplementation(() => "made" as never);
      expect(await call("/a", "all", [])).toBe("made");
    });

    it("will give the value as it was sent if it waits again once settled", async () => {
      const { call, clientFor } = client();
      const wait = vi.fn(() => {
        throw Promise.resolve();
      });

      clientFor(base(wait), "/a", "Note");
      serve({ body: tag(1, "/a/note") });

      expect(await call("/a", "all", [])).toBe(1);
      expect(wait).toHaveBeenCalledTimes(2);
    });

    it("will stop waiting when the call is aborted or times out", async () => {
      const { api, clientFor } = client();
      const stop = new AbortController();
      const never = () => {
        throw new Promise(() => {});
      };

      clientFor(base(never), "/a", "Note");
      serve({ body: tag(1, "/a/note") }, { body: tag(1, "/a/note") });

      await expect(api.a.with({ timeout: 20 }).one()).rejects.toThrow(/timed out|timeout/i);

      const waiting = api.a.with({ signal: stop.signal }).one();

      setTimeout(() => stop.abort(new Error("Gone.")), 10);
      await expect(waiting).rejects.toThrow("Gone.");
    });

    it("will leave no listener on a signal once it has waited", async () => {
      const { api, clientFor } = client();
      const { signal } = new AbortController();
      const added = vi.spyOn(signal, "addEventListener");
      const removed = vi.spyOn(signal, "removeEventListener");

      clientFor(base(() => {
        throw Promise.reject(new Error("Sign in first."));
      }), "/a", "Note");
      serve({ body: tag(1, "/a/note") });

      expect(await api.a.with({ signal }).one()).toBe(1);
      expect(added).toHaveBeenCalledTimes(1);
      expect(removed.mock.calls).toEqual([added.mock.calls[0].slice(0, 2)]);
    });

    it("will not start waiting for a call aborted as its reply was read", async () => {
      const { api, clientFor } = client();
      const stop = new AbortController();

      clientFor(base(() => {
        stop.abort(new Error("Gone."));
        throw new Promise(() => {});
      }), "/a", "Note");
      serve({ body: tag(1, "/a/note") });

      await expect(api.a.with({ signal: stop.signal }).one()).rejects.toThrow("Gone.");
    });

    it("will throw what else it throws", async () => {
      const { call, clientFor } = client();

      clientFor(base(() => {
        throw new Error("Odd row.");
      }), "/a", "Note");
      serve({ body: tag(1, "/a/note") });

      await expect(call("/a", "all", [])).rejects.toThrow("Odd row.");
    });
  });

  it("will throw if the base has no static client", () => {
    const { clientFor } = client();

    expect(() => clientFor(class Table {}, "/todos", "Cart")).toThrow("Cart: its base Table has no static client().");
    expect(() => clientFor(undefined, "/todos", "Cart")).toThrow("Cart: its base has no static client().");
  });
});

describe("call", () => {
  it("will POST the arguments to its path with no connection id, and resolve the value alone", async () => {
    history.replaceState(null, "", "/blog/hello/edit?draft=1");
    const fetch = serve({ body: 3 });

    expect(await call("/admin", "users:add", [1, 2])).toBe(3);
    expect(fetch).toHaveBeenCalledWith("/admin/users:add", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "[1,2]",
    });
  });

  it("will throw a failed call's message", async () => {
    serve({ body: { detail: "Internal error." }, status: 500, epoch: "" });
    await expect(call("/", "fail", [])).rejects.toThrow("Internal error.");
  });

  it("will rebuild an exported error class with its fields", async () => {
    const Limit = define("/tally#Limit", "Limit");
    serve({ body: { type: "/tally#Limit", detail: "Over 3", status: 409, limit: 3 }, status: 409 });

    const error = (await call("/", "add", []).catch((e: Error) => e)) as Error;

    expect(error).toBeInstanceOf(Limit);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ name: "Limit", message: "Over 3", status: 409, limit: 3 });
  });

  it("will throw a plain Error for a class this client never imported", async () => {
    serve({ body: { type: "/other#Nope", detail: "No", status: 409 }, status: 409 });

    const error = (await call("/", "add", []).catch((e: Error) => e)) as Error;

    expect(error.constructor).toBe(Error);
    expect(error).toMatchObject({ message: "No", status: 409 });
  });
});

describe("api", () => {
  it("will call by place in the tree - the path its nodes, the name its last", async () => {
    const fetch = serve({ body: 1 }, { body: 2 });
    const { api } = client<{ ping(): Promise<string>; admin: { users: { ban(id: number): Promise<void> } } }>();

    expect(await api.admin.users.ban(7)).toBe(1);
    expect(fetch).toHaveBeenLastCalledWith("/admin/users/ban", expect.objectContaining({ body: "[7]" }));

    expect(await api.ping()).toBe(2);
    expect(fetch).toHaveBeenLastCalledWith("/ping", expect.objectContaining({ body: undefined }));
  });

  it("will give one node per name, to keep a call stable as a callback", () => {
    const { api } = client();

    expect(api.claim.search).toBe(api.claim.search);
    expect(api.claim).toBe(api.claim);
    expect(api.with({}).claim).not.toBe(api.claim);
  });

  it("will not be a thenable or a symbol's holder, and its root is not a call", async () => {
    const { api } = client();

    expect(api.then).toBeUndefined();
    expect(api[Symbol.iterator as never]).toBeUndefined();
    expect(await Promise.resolve(api.claim)).toBe(api.claim);
    expect(() => api()).toThrow("The client's root is not a call - name one: api.list().");
  });

  it("will abort the calls under a node when its signal does", async () => {
    vi.stubGlobal("fetch", vi.fn((_: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason)))));
    const { api } = client();
    const control = new AbortController();
    const pending = api.with({ signal: control.signal }).claim.search();

    control.abort(new Error("Stopped."));

    await expect(pending).rejects.toThrow("Stopped.");
  });

  it("will fail the calls under a node after its timeout, nested options extending the outer", async () => {
    const fetch = vi.fn((_: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason))));
    vi.stubGlobal("fetch", fetch);
    const { api } = client();
    const control = new AbortController();
    const pending = api.with({ signal: control.signal }).claim.with({ timeout: 5 }).search();

    await expect(pending).rejects.toMatchObject({ name: "TimeoutError" });
    expect(control.signal.aborted).toBe(false);

    serve({ body: 1 });
    expect(await api.claim.search()).toBe(1);
  });
});

describe("errors", () => {
  class Duplicate extends Error {
    constructor(message: string, public existing = "") { super(message); }
  }

  it("will rebuild an error as the class given for its id, fields and all", async () => {
    serve({ body: { type: "Duplicate", detail: "Taken", status: 409, existing: "a" }, status: 409 });
    const { call } = client({ errors: { Duplicate } });

    const error = await call("/", "add", []).catch((e: Error) => e);

    expect(error).toBeInstanceOf(Duplicate);
    expect(error).toMatchObject({ message: "Taken", existing: "a", status: 409 });
  });

  it("will take error classes configured later, and define a given one as itself", async () => {
    serve({ body: { type: "Duplicate", detail: "Taken" }, status: 409 });
    const rpc = client();

    rpc.configure({ errors: { Duplicate } });

    expect(rpc.define("Duplicate", "Duplicate")).toBe(Duplicate);
    expect(await rpc.call("/", "add", []).catch((e: Error) => e)).toBeInstanceOf(Duplicate);
  });
});

describe("reply", () => {
  it("will resolve a 2xx JSON reply as the value, and a 204 as undefined", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: true }, { status: 201 })));
    expect(await client().call("/tally", "add")).toEqual({ ok: true });

    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
    expect(await client().call("/tally", "add")).toBeUndefined();
  });

  it("will reject any other reply with an HttpError carrying its status, plain JSON included", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Gated.", { status: 200 })));
    const text = await client().call("/tally", "add", []).catch((e: Error) => e);

    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: false }, { status: 403 })));
    const json = await client().call("/tally", "add", []).catch((e: Error) => e);

    expect(text).toBeInstanceOf(shared.HttpError);
    expect(text).toMatchObject({ message: "Gated.", status: 200 });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 502 })));
    const bare = await client().call("/tally", "add", []).catch((e: Error) => e);

    expect(json).toMatchObject({ message: '{"ok":false}', status: 403 });
    expect(bare).toMatchObject({ message: "", status: 502 });
  });

  it("will send a keyed body as given, and no body for none", async () => {
    const fetch = serve({ body: 1 }, { body: 2 });

    await client().call("/tally", "add", { a: 1, b: undefined });
    expect(fetch).toHaveBeenLastCalledWith("/tally/add", expect.objectContaining({ body: '{"a":1}' }));

    await client().call("/", "ping");
    expect(fetch).toHaveBeenLastCalledWith("/ping", expect.objectContaining({ body: undefined, headers: { "content-type": "application/json" } }));
  });
});

describe("configure", () => {
  const add = vi.fn(async (a: number, b: number) => a + b);
  const inProcess = handler({ tally: { add } });
  const transport = vi.fn(async (request: Request) => (await inProcess(request))!);

  beforeEach(() => {
    add.mockClear();
    transport.mockClear();
  });

  it("will prefix each call's path with a base", async () => {
    const fetch = serve({ body: 3 }, { body: 4 });
    const rpc = client({ base: "https://api.example.com" });

    expect(await rpc.call("/tally", "add", [1, 2])).toBe(3);
    expect(fetch).toHaveBeenLastCalledWith("https://api.example.com/tally/add", expect.objectContaining({ method: "POST" }));

    rpc.configure({ base: "https://other.example.com/v1" });

    expect(await rpc.call("/tally", "add", [2, 2])).toBe(4);
    expect(fetch).toHaveBeenLastCalledWith("https://other.example.com/v1/tally/add", expect.anything());
  });

  it("will send a call through a transport instead of fetch, in process", async () => {
    const fetch = serve();
    const rpc = client({ transport, headers: () => ({ authorization: "Bearer a" }) });

    expect(await rpc.call("/tally", "add", [1, 2])).toBe(3);
    expect(add).toHaveBeenCalledWith(1, 2);
    expect(fetch).not.toHaveBeenCalled();

    const [request] = transport.mock.calls[0];

    expect(request.url).toBe("http://localhost/tally/add");
    expect(request.method).toBe("POST");
    expect(request.headers.get("authorization")).toBe("Bearer a");
    expect(request.headers.get("content-type")).toBe("application/json");
  });

  it("will keep earlier options when configured again", async () => {
    const rpc = client({ base: "http://rpc.test" });
    let token = "a";

    rpc.configure({ transport });
    rpc.configure({ headers: () => ({ authorization: `Bearer ${token}` }) });

    await rpc.call("/tally", "add", [1, 2]);
    token = "b";
    await rpc.call("/tally", "add", [1, 2]);

    const sent = transport.mock.calls.map(([request]) => [request.url, request.headers.get("authorization")]);

    expect(sent).toEqual([["http://rpc.test/tally/add", "Bearer a"], ["http://rpc.test/tally/add", "Bearer b"]]);
  });

  it("will throw if a relative base has no page location to resolve against", async () => {
    const fetch = serve();
    vi.stubGlobal("location", undefined);

    await expect(client({ base: "/api" }).call("/tally", "add", [])).rejects.toThrow(
      'Cannot send to /api/tally/add - a relative base needs a page location to resolve against. Pass an absolute base: configure({ base: "https://api.example.com" }).',
    );
    await expect(client({ transport }).call("/tally", "add", [])).rejects.toThrow("Pass an absolute base");
    expect(fetch).not.toHaveBeenCalled();
    expect(transport).not.toHaveBeenCalled();
  });

  it("will send through a transport to an absolute base without a page location", async () => {
    vi.stubGlobal("location", undefined);

    expect(await client({ base: "http://rpc.test", transport }).call("/tally", "add", [2, 2])).toBe(4);
    expect(transport.mock.calls[0][0].url).toBe("http://rpc.test/tally/add");
  });

  it("will configure the shared client its exports call through", async () => {
    shared.configure({ transport });
    const Limit = shared.define("/tally#Limit", "Limit");

    expect(await shared.call("/tally", "add", [2, 3])).toBe(5);
    expect(transport).toHaveBeenCalledTimes(1);

    shared.configure({ transport: undefined });
    serve({ body: { type: "/tally#Limit", detail: "Over" }, status: 409 });

    await expect(shared.call("/tally", "add", [])).rejects.toBeInstanceOf(Limit);
  });
});

describe("values", () => {
  it("will carry what JSON loses both ways through a call, in process", async () => {
    const later = vi.fn(async (when: Date, step: bigint | undefined, tags: Set<string>) => ({ at: new Date(when.getTime() + Number(step ?? 1000n)), tags: [...tags], step }));
    const inProcess = handler({ clock: { later } });
    const rpc = client({ base: "http://localhost", transport: async request => (await inProcess(request))! });
    const when = new Date("2026-11-08T12:00:00.000Z");

    expect(await rpc.call("/clock", "later", [when, undefined, new Set(["a"])])).toEqual({ at: new Date("2026-11-08T12:00:01.000Z"), tags: ["a"] });
    expect(later).toHaveBeenCalledWith(when, undefined, new Set(["a"]));
  });

  it("will carry a thrown error's fields the same way", async () => {
    class Late extends Error {
      due = new Date("2026-11-08T12:00:00.000Z");
      left = 3n;
    }

    const check = async () => {
      throw new Late("Overdue.");
    };
    const inProcess = handler({ clock: { check } }, { errors: { "clock#Late": Late } });
    const rpc = client({ base: "http://localhost", transport: async request => (await inProcess(request))! });
    const Remote = rpc.define("clock#Late", "Late");
    const error = await rpc.call("/clock", "check", []).catch(error => error);

    expect(error).toBeInstanceOf(Remote);
    expect(error).toMatchObject({ message: "Overdue.", due: new Date("2026-11-08T12:00:00.000Z"), left: 3n });
    expect(error).not.toHaveProperty("status");
  });
});
