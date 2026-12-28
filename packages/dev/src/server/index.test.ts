import { describe, expect, it, vi } from "vitest";
import * as rpc from "@expressive/rpc";
import { Current, HttpError } from "@expressive/rpc";
import * as dev from "../index";

import * as server from ".";
import { compose } from ".";

it("will re-export rpc's HTTP error family from both entry points", () => {
  for (const name of ["HttpError", "BadRequest", "Unauthorized", "PaymentRequired", "Forbidden", "NotFound", "MethodNotAllowed", "Conflict", "Gone", "PayloadTooLarge", "UnprocessableEntity", "TooManyRequests", "InternalError", "NotImplemented", "ServiceUnavailable", "Redirect"] as const) {
    expect(dev[name]).toBe(rpc[name]);
    expect(server[name]).toBe(rpc[name]);
  }
});

it("will compose settings alone, pages through assets", async () => {
  const app = compose({ handle: async ({ next }) => new Response(`${(await next()).status}`) });
  const assets = { fetch: async () => new Response("shell") };

  expect(await (await app(new Request("http://x/invite/abc"), { assets })).text()).toBe("200");
  expect(await (await compose()(new Request("http://x/"))).text()).toBe("Not found.");
});

class Taken extends HttpError {
  status = 409;
}

const tally = {
  async add(a: number, b: number) {
    if (!b) throw new Taken("zero");
    return a + b;
  },
  async name() {
    return (Current.get().env as { NAME?: string }).NAME;
  },
  Taken,
};

const refs: NonNullable<NonNullable<Parameters<typeof compose>[1]>["api"]> = {
  prefix: "/api",
  routes: [{ name: "api/tally.ts", path: ["tally"], kind: "call", calls: { add: ["a", "b"], name: [] }, classes: { Taken: "Taken" }, module: tally }],
};

const post = (name: string, args: unknown, at = "/api/tally") =>
  new Request(`http://localhost${at}/${name}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(args) });

const json = async (response: Response | Promise<Response>) => (await response).json();

describe("compose for a build", () => {
  it("will answer calls with the env the host passed, else 404", async () => {
    const app = compose({ target: "fetch" }, { api: refs, pages: {} });

    expect(await json(app(post("add", [2, 3])))).toEqual(5);
    expect(await json(app(post("name", []), { env: { NAME: "prod" } as object }))).toEqual("prod");
    expect((await app(post("name", []))).status).toBe(204);
    expect((await app(new Request("http://localhost/"))).status).toBe(404);
    expect((await app(post("add", [2, 3], "/tally"))).status).toBe(404);
  });

  it("will serve pages through assets with the shell for a page route", async () => {
    const assets = { fetch: async (request: Request) => (new URL(request.url).pathname === "/200.html" ? new Response("shell") : new Response(null, { status: 404 })) };
    const app = compose({}, { pages: { patterns: ["/blog/:slug"] } });

    expect(await (await app(new Request("http://localhost/blog/a"), { assets })).text()).toBe("shell");
    expect((await app(new Request("http://localhost/blog/a"))).status).toBe(404);
  });

  it("will serve api/ routes from the modules in the entry's order", async () => {
    const hello = { GET: () => ({ hello: Current.get().params.id }) };
    const gate = { default: () => true };
    const account = { async rename(name: string) { return `${name}!`; }, Taken };
    const app = compose({}, { api: { prefix: "/api", routes: [
      { name: "api/index.ts", path: [], kind: "gate", module: gate },
      { name: "api/(hello).ts", path: [":id"], kind: "route", module: hello },
      { name: "api/account.ts", path: ["account"], kind: "call", calls: { rename: ["name"] }, classes: { t1: "Taken" }, module: account },
      { name: "api/where.ts", path: ["where"], kind: "call", calls: { where: [] }, module: { where: async () => "here" } },
    ] } });

    expect(await json(app(new Request("http://localhost/api/a")))).toEqual({ hello: "a" });
    expect((await app(new Request("http://localhost/api/a/b"))).status).toBe(404);
    expect(await json(app(post("rename", { name: "ada" }, "/api/account")))).toEqual("ada!");
    expect(await json(app(post("where", [], "/api/where")))).toEqual("here");
  });

  it("will serve app/'s _ calls from the modules the entry passes, gates first", async () => {
    const app = compose({}, { pages: {}, modules: { prefix: "", routes: [
      { name: "app/(admin)/_index.ts", path: ["admin"], kind: "gate", module: { default: () => { if (!Current.get().request.headers.has("x-pass")) throw new Taken("refused"); return true; } } },
      { name: "app/(admin)/_index.ts", path: ["admin"], kind: "call", calls: { add: ["a", "b"] }, classes: { "/admin#Taken": "Taken" }, module: tally },
    ] } });
    const refused = await app(post("add", [1, 2], "/admin"));

    expect([refused.status, (await refused.json()).type]).toEqual([409, "/admin#Taken"]);
    expect(await json(app(new Request("http://localhost/admin/add", { method: "POST", headers: { "content-type": "application/json", "x-pass": "1" }, body: "[1, 2]" })))).toEqual(3);
  });

  it("will refuse every call below a _ gate whose default is no function", async () => {
    const app = compose({}, { pages: {}, modules: { prefix: "", routes: [
      { name: "app/_index.ts", path: [], kind: "gate", module: { default: undefined } },
      { name: "app/_index.ts", path: [], kind: "call", calls: { add: ["a", "b"] }, module: tally },
    ] } });
    const refused = await app(post("add", [1, 2], ""));

    expect(refused.status).toBe(500);
  });

  it("will reply a thrown error class with its status", async () => {
    const response = await compose({}, { api: refs, pages: {} })(post("add", [1, 0]));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ type: "Taken", detail: "zero" });
  });

  it("will run handle around every request with the host's ctx", async () => {
    const ctx = { waitUntil: vi.fn() };
    const app = compose({
      async handle({ request, ctx, next }) {
        ctx.waitUntil(Promise.resolve());
        if (new URL(request.url).pathname === "/hello") return new Response("hello");
        return next();
      },
    }, { api: refs, pages: {} });

    expect(await (await app(new Request("http://localhost/hello"), { ctx })).text()).toBe("hello");
    expect(await json(app(post("add", [1, 2]), { ctx }))).toEqual(3);
    expect(ctx.waitUntil).toHaveBeenCalledTimes(2);
  });
});
