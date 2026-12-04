import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { connect, type AddressInfo } from "node:net";
import { expect, it } from "vitest";

import { listener, local } from "./local";

it("will serve the client's files, caching the assets folder, with env over the given files", async () => {
  const client = mkdtempSync(join(tmpdir(), "client-"));
  mkdirSync(join(client, "static"));
  writeFileSync(join(client, "static", "app.js"), "1");
  writeFileSync(join(client, "robots.txt"), "robots");

  const live = {};
  const options = local(client, { NAME: "file" }, "static");
  const ctx = { waitUntil: () => {} };
  const read = (env: unknown) => {
    const bound = options(env).env as Record<string, unknown>;
    return [bound.NAME, bound.LIVE === live];
  };

  expect(await (await options().assets!.fetch(new Request("http://x/robots.txt"))).text()).toBe("robots");
  expect((await options().assets!.fetch(new Request("http://x/static/app.js"))).headers.get("cache-control")).toContain("immutable");
  expect(options(undefined, ctx).ctx).toBe(ctx);
  expect(options().env).toBe(options().env);
  expect(read(undefined)).toEqual(["file", false]);
  expect(read({ NAME: "bound", LIVE: live })).toEqual(["file", true]);
  expect(read(Object.assign(Object.create(null), { LIVE: live }))).toEqual(["file", true]);
  expect(read(new (class Server { LIVE = live; NAME = "server"; })())).toEqual(["file", false]);
  expect(read("env")).toEqual(["file", false]);
  expect((await local(client, {})().assets!.fetch(new Request("http://x/assets/x.js"))).status).toBe(404);
});

it("will answer every request as a Node listener, an unreadable one with 400", async () => {
  const options = local(mkdtempSync(join(tmpdir(), "client-")), {});
  const server = createServer(listener(async (request, { env } = {}) => Response.json([new URL(request.url).pathname, typeof env]), options)).listen(0);

  await new Promise(done => server.once("listening", done));

  const { port } = server.address() as AddressInfo;
  const bad = await new Promise<string>(done => {
    const socket = connect(port, "localhost", () => void socket.end("GET / HTTP/1.1\r\nHost: a:b\r\nConnection: close\r\n\r\n"));
    let out = "";
    socket.on("data", chunk => (out += chunk));
    socket.on("close", () => done(out.split("\r\n")[0]));
  });

  expect(await (await fetch(`http://localhost:${port}/a`)).json()).toEqual(["/a", "object"]);
  expect(bad).toBe("HTTP/1.1 400 Bad Request");
  server.closeAllConnections();
  server.close();
});
