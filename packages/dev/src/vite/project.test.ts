// @vitest-environment happy-dom

import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { Agent, get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { hasPages, resolveProject, serverEntry } from "./project";

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "project-"));

  for (const [file, source] of Object.entries(files)) {
    mkdirSync(join(root, file, ".."), { recursive: true });
    writeFileSync(join(root, file), source);
  }

  return root;
}

describe("serverEntry", () => {
  const start = async (env: { PORT?: string }, port = 0) => {
    const root = project({
      "app.tsx": "",
      "index.ts": `export default { port: ${port} };`,
      "node_modules/host/package.json": `{ "type": "module", "exports": { "./node": "./node.js" } }`,
      "node_modules/host/node.js": `
        import { Server } from "node:http";
        const { listen } = Server.prototype;
        Server.prototype.listen = function (port, done) { console.log("asked " + port); return listen.call(this, 0, () => { console.log("at " + this.address().port); done(); }); };
        export default (req, res) => { console.log("got"); setTimeout(() => res.end("done"), 300); };
      `,
    });

    writeFileSync(join(root, "server.mjs"), serverEntry("host", resolveProject(root), root, []));

    const child = spawn(process.execPath, ["server.mjs"], { cwd: root, env: { ...process.env, PORT: undefined, ...env } });
    let output = "";

    child.stdout.on("data", data => (output += data));

    const said = (text: RegExp) => vi.waitFor(() => output.match(text) ?? Promise.reject(new Error(output)), { timeout: 5000 });

    return { child, said, asked: (await said(/asked (.+)\n/))[1] };
  };

  it("will listen on PORT over its settings, unless empty", async () => {
    const ports = await Promise.all([{ PORT: "8123" }, { PORT: "" }, {}].map(async env => {
      const { child, asked } = await start(env, 4000);

      child.kill("SIGKILL");
      return asked;
    }));

    expect(ports).toEqual(["8123", "4000", "4000"]);
  });

  it.each(["SIGTERM", "SIGINT"] as const)("will finish a request it has on %s, then exit", async signal => {
    const { child, said } = await start({});
    const [, port] = await said(/at (\d+)/);
    const agent = new Agent({ keepAlive: true });
    const reply = new Promise<string>(done => get(`http://127.0.0.1:${port}/`, { agent }, response => response.on("data", data => done(`${data}`))));
    const exit = once(child, "exit");

    await said(/got/);
    child.kill(signal);

    expect(await reply).toBe("done");
    const replied = Date.now();

    expect(await exit).toEqual([0, null]);
    expect(Date.now() - replied).toBeLessThan(2000);
    agent.destroy();
  });
});

describe("resolveProject", () => {
  it("will find a single-file app with an index.ts", () => {
    const root = project({ "src/app.tsx": "", "index.ts": "" });

    expect(resolveProject(root)).toEqual({
      root,
      appPath: join(root, "src/app.tsx"),
      configPath: join(root, "index.ts"),
    });
  });

  it("will throw if app/ and app.tsx both exist", () => {
    expect(() => resolveProject(project({ "app/index.tsx": "", "app.tsx": "" }))).toThrow("pick routed mode or single-file");
  });

  it("will throw if app.tsx and src/app.tsx both exist", () => {
    expect(() => resolveProject(project({ "app.tsx": "", "src/app.tsx": "" }))).toThrow("pick one");
  });

  it("will throw if there is no app", () => {
    expect(() => resolveProject(project({}))).toThrow("Missing app.tsx");
  });

  it("will take api/ alone, without pages", () => {
    const found = resolveProject(project({ "api/(health).ts": "" }));

    expect(found.appPath).toBeUndefined();
    expect(hasPages(found)).toBe(false);
  });

  it("will throw if index.html has no app", () => {
    expect(() => resolveProject(project({ "api/(health).ts": "", "index.html": "" }))).toThrow("Found index.html but no app");
  });
});
