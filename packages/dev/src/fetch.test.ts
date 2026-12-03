import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { Current, HttpError } from "@expressive/rpc";

import { compose, type ApiRefs } from "./fetch";
import type { HandleArgs } from "./settings";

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

const refs: ApiRefs = {
  prefix: "/api",
  routes: [{ name: "api/(tally).ts", path: ["tally"], index: false, calls: { add: ["a", "b"], name: [] }, classes: { Taken: "Taken" } }],
};

const post = (name: string, args: unknown, at = "/api/tally") =>
  new Request(`http://localhost${at}/${name}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(args) });

const json = async (response: Response | Promise<Response>) => (await response).json();

describe("compose", () => {
  it("will answer calls with the env the host passed, else 404", async () => {
    const { fetch } = compose({ target: "fetch" }, [tally], refs);

    expect(await json(fetch(post("add", [2, 3])))).toEqual(5);
    expect(await json(fetch(post("name", []), { NAME: "prod" } as object))).toEqual("prod");
    expect((await fetch(post("name", []))).status).toBe(204);
    expect((await fetch(new Request("http://localhost/"))).status).toBe(404);
    expect((await fetch(post("add", [2, 3], "/tally"))).status).toBe(404);
  });

  it("will serve pages from env.ASSETS by default, with the shell for a page route", async () => {
    const ASSETS = { fetch: vi.fn(async (request: Request) => new URL(request.url).pathname === "/200.html" ? new Response("shell") : new Response(null, { status: 404 })) };
    const { fetch } = compose({ target: "fetch" }, [], null, { patterns: ["/blog/:slug"] });
    const blog = new Request("http://localhost/blog/a");

    expect(await (await fetch(blog, { ASSETS } as object)).text()).toBe("shell");
    expect((await fetch(blog, { ASSETS: {} } as object)).status).toBe(404);
    expect((await fetch(blog)).status).toBe(404);
    expect(ASSETS.fetch).toHaveBeenCalledTimes(2);
  });

  it("will serve the node target's files and shell, with env over the given files", async () => {
    const client = mkdtempSync(join(tmpdir(), "client-"));
    mkdirSync(join(client, "static"));
    writeFileSync(join(client, "200.html"), "shell");
    writeFileSync(join(client, "static", "app.js"), "1");
    writeFileSync(join(client, "robots.txt"), "robots");

    const settings = { handle: ({ request, env }: HandleArgs) => (new URL(request.url).pathname === "/env" ? Response.json([(env as Record<string, unknown>).NAME, (env as Record<string, unknown>).LIVE === live]) : undefined) };
    const live = {};
    const { fetch } = compose(settings, [], null, { patterns: ["/blog/:slug"], assetsDir: "static" }, { client, env: { NAME: "file" } });
    const html = { headers: { accept: "text/html" } };
    const read = async (reply: Promise<Response>) => `${(await reply).status} ${await (await reply).text()}`;

    expect(await read(fetch(new Request("http://localhost/blog/a")))).toBe("200 shell");
    expect(await read(fetch(new Request("http://localhost/nope", html)))).toBe("404 shell");
    expect(await read(fetch(new Request("http://localhost/robots.txt")))).toBe("200 robots");
    expect((await fetch(new Request("http://localhost/static/app.js"))).headers.get("cache-control")).toContain("immutable");
    expect((await fetch(new Request("http://localhost/robots.txt"))).headers.has("cache-control")).toBe(false);
    expect(await json(fetch(new Request("http://localhost/env")))).toEqual(["file", false]);
    expect(await json(fetch(new Request("http://localhost/env"), { NAME: "bound", LIVE: live } as object))).toEqual(["file", true]);
    expect(await json(fetch(new Request("http://localhost/env"), Object.assign(Object.create(null), { LIVE: live })))).toEqual(["file", true]);
    expect(await json(fetch(new Request("http://localhost/env"), new (class Server { LIVE = live; NAME = "server"; })() as object))).toEqual(["file", false]);
    expect((await compose({}, [], null, undefined, { client, env: {} }).fetch(new Request("http://localhost/assets/x.js"))).headers.has("cache-control")).toBe(false);
  });

  it("will serve api/ routes from the modules in the entry's order", async () => {
    const hello = { GET: () => ({ hello: Current.get().params.id }) };
    const gate = { default: () => {} };
    const account = { async rename(name: string) { return `${name}!`; }, Taken };
    const { fetch } = compose({}, [gate, hello, account], { prefix: "/api", routes: [
      { name: "api/index.ts", path: [], index: true },
      { name: "api/[id].ts", path: [":id"], index: false },
      { name: "api/account/index.ts", path: ["account"], index: true, calls: { rename: ["name"] }, classes: { t1: "Taken" } },
    ] });

    expect(await json(fetch(new Request("http://localhost/api/a")))).toEqual({ hello: "a" });
    expect((await fetch(new Request("http://localhost/api/a/b"))).status).toBe(404);
    expect(await json(fetch(post("rename", { name: "ada" }, "/api/account")))).toEqual("ada!");
  });

  it("will answer a call from a route without error classes, and 404 with nothing composed", async () => {
    const { fetch } = compose({}, [{ where: async () => "here" }], { prefix: "/api", routes: [{ name: "api/where.ts", path: ["where"], index: false, calls: { where: [] } }] });

    expect(await json(fetch(post("where", [], "/api/where")))).toEqual("here");
    expect((await compose({}).fetch(new Request("http://localhost/"))).status).toBe(404);
  });

  it("will reply a thrown error class with its status", async () => {
    const { fetch } = compose({}, [tally], refs);
    const response = await fetch(post("add", [1, 0]));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ type: "Taken", detail: "zero" });
  });

  it("will run handle around every request with the host's ctx", async () => {
    const ctx = { waitUntil: vi.fn() };
    const { fetch } = compose({
      async handle({ request, ctx, next }) {
        ctx.waitUntil(Promise.resolve());
        if (new URL(request.url).pathname === "/hello") return new Response("hello");
        return next();
      },
    }, [tally], refs);

    expect(await (await fetch(new Request("http://localhost/hello"), {}, ctx)).text()).toBe("hello");
    expect(await json(fetch(post("add", [1, 2]), {}, ctx))).toEqual(3);
    expect(ctx.waitUntil).toHaveBeenCalledTimes(2);
  });

});
