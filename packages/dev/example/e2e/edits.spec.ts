import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { test as base, expect } from "@playwright/test";

const ROOT = join(import.meta.dirname, "..");
const headers = { authorization: "Bearer example", "content-type": "application/json" };

/** A copy of this example under its own `expressive dev`, to edit while it runs. */
interface Live {
  /** The status and body a route answers. */
  get(path: string): Promise<unknown[]>;
  add(text: string): Promise<unknown>;
  notes(): Promise<unknown>;
  edit(file: string, from: string, to: string): void;
  write(file: string, text: string): void;
  path(file: string): string;
  git(...args: string[]): void;
  /** What the terminal says since `mark`, or since it started. */
  said(): string;
  mark(): void;
  process: ChildProcess;
}

const test = base.extend<{ live: Live }>({
  live: async ({}, use) => {
    mkdirSync(join(ROOT, ".live"), { recursive: true });

    const dir = mkdtempSync(join(ROOT, ".live/app-"));
    const path = (file: string) => join(dir, file);

    for (const each of ["index.ts", "api", "server"]) cpSync(join(ROOT, each), path(each), { recursive: true });

    const probe = createServer().listen(0);
    const port = await new Promise<number>(resolve => probe.on("listening", () => resolve((probe.address() as { port: number }).port)));

    await new Promise(resolve => probe.close(resolve));

    let output = "";
    const app = spawn(process.execPath, [join(ROOT, "../dist/cli.js"), "dev", "--port", String(port)], { cwd: dir, env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" }, stdio: "pipe" });

    for (const stream of [app.stdout, app.stderr]) stream.on("data", data => (output += data));

    const ask = (at: string, init?: RequestInit) => fetch(`http://localhost:${port}/api/${at}`, { ...init, headers });
    const write = (file: string, text: string) => {
      mkdirSync(dirname(path(file)), { recursive: true });
      writeFileSync(path(file), text);
    };

    try {
      await expect(async () => expect((await ask("health")).status).toBe(200)).toPass();
      await use({
        path,
        write,
        process: app,
        said: () => output,
        mark: () => void (output = ""),
        get: async at => {
          const reply = await ask(at);
          const text = await reply.text();

          return [reply.status, reply.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text];
        },
        add: async text => (await ask("notes/all", { method: "POST", body: JSON.stringify({ text }) })).json(),
        notes: async () => (await ask("notes/all")).json(),
        edit(file, from, to) {
          const text = readFileSync(path(file), "utf8");

          expect(text).toContain(from);
          write(file, text.replace(from, to));
        },
        git: (...args) => void execFileSync("git", ["-c", "user.name=example", "-c", "user.email=example@localhost", "-c", "commit.gpgsign=false", ...args], { cwd: dir, stdio: "pipe" }),
      });
      expect(app.exitCode).toBe(null);
    } finally {
      const gone = new Promise(resolve => app.on("exit", resolve));

      app.kill();
      await gone;
      rmSync(dir, { recursive: true, force: true });
    }
  },
});

test("answers with a value as edited, in the route or a file it imports", async ({ live }) => {
  live.edit("api/(health).ts", "ok: true", 'ok: true, version: "one"');
  await expect.poll(() => live.get("health")).toEqual([200, { ok: true, version: "one" }]);

  live.write("server/version.ts", `export const version = "two";`);
  live.write("api/(health).ts", `import { version } from "../server/version";\nexport const GET = () => ({ version });`);
  await expect.poll(() => live.get("health")).toEqual([200, { version: "two" }]);

  live.edit("server/version.ts", "two", "three");
  await expect.poll(() => live.get("health")).toEqual([200, { version: "three" }]);
});

test("keeps what a Model holds through edits to its routes, gate and methods", async ({ live }) => {
  await live.add("Feed the cat");

  live.edit("api/notes/(all).ts", "=> notes.list", "=> notes.list.map(text => text.toUpperCase())");
  await expect.poll(live.notes).toEqual(["WATER THE PLANTS", "FEED THE CAT"]);

  live.edit("server/notes.ts", "[...this.list, text]", "[text, ...this.list]");
  await expect.poll(live.said).toContain("ran again server/notes.ts");
  await live.add("Call home");
  expect(await live.notes()).toEqual(["CALL HOME", "WATER THE PLANTS", "FEED THE CAT"]);

  live.edit("api/notes/index.ts", "Bearer example", "Bearer other");
  await expect.poll(async () => (await live.get("notes/all"))[0]).toBe(401);
  live.edit("api/notes/index.ts", "Bearer other", "Bearer example");
  await expect.poll(live.notes).toEqual(["CALL HOME", "WATER THE PLANTS", "FEED THE CAT"]);
  expect(live.said()).not.toContain("started over");
});

test("starts a Model over as its fields change, and says so", async ({ live }) => {
  await live.add("Feed the cat");
  live.edit("server/notes.ts", "Water the plants", "Sweep the floor");
  await expect.poll(live.notes).toEqual(["Sweep the floor"]);
  await expect.poll(live.said).toContain("started over: Notes");
});

test("fails while a file is broken, and goes on with its state once fixed", async ({ live }) => {
  await live.add("Feed the cat");

  live.edit("server/notes.ts", "export const notes", "export const notes = = ");
  await expect.poll(async () => (await live.get("notes/all"))[0]).toBe(500);
  await expect.poll(live.said).toContain("no longer runs");
  expect((await live.get("health"))[0]).toBe(200);

  live.edit("server/notes.ts", "export const notes = = ", "export const notes");
  await expect.poll(live.notes).toEqual(["Water the plants", "Feed the cat"]);
});

test("serves a route as it is added, renamed and deleted", async ({ live }) => {
  const status = async (path: string) => (await live.get(path))[0];

  live.write("api/(hello).ts", `export const GET = () => "hello";`);
  await expect.poll(() => live.get("hello")).toEqual([200, "hello"]);

  renameSync(live.path("api/(hello).ts"), live.path("api/(hi).ts"));
  await expect.poll(() => Promise.all([status("hello"), status("hi")])).toEqual([404, 200]);

  rmSync(live.path("api/(hi).ts"));
  await expect.poll(() => status("hi")).toBe(404);
});

test("answers a request begun before an edit", async ({ live }) => {
  live.write("api/(slow).ts", `export const GET = async () => { globalThis.begun = true; await new Promise(resolve => setTimeout(resolve, 1500)); return "before"; };`);
  live.write("api/(begun).ts", `export const GET = () => { const { begun = false } = globalThis; globalThis.begun = false; return { begun }; };`);
  await expect.poll(() => live.get("slow")).toEqual([200, "before"]);
  await expect.poll(() => live.get("begun")).toEqual([200, { begun: true }]);

  const slow = live.get("slow");

  await expect.poll(() => live.get("begun")).toEqual([200, { begun: true }]);
  live.write("api/(slow).ts", `export const GET = () => "after";`);
  await expect.poll(() => live.get("slow")).toEqual([200, "after"]);
  expect(await slow).toEqual([200, "before"]);
});

test("follows an editor which saves to another file and renames it over", async ({ live }) => {
  await live.add("Feed the cat");

  for (const word of ["one", "two", "three"]) {
    live.write("api/(health).ts~", `export const GET = () => "${word}";`);
    renameSync(live.path("api/(health).ts~"), live.path("api/(health).ts"));
    await expect.poll(() => live.get("health")).toEqual([200, word]);

    live.write("server/notes.ts~", readFileSync(live.path("server/notes.ts"), "utf8").replace(/return (.*);/, `return "${word}";`));
    live.mark();
    renameSync(live.path("server/notes.ts~"), live.path("server/notes.ts"));
    await expect.poll(live.said).toContain("ran again server/notes.ts");
  }

  expect(await live.add("Call home")).toEqual({ count: "three" });
  expect(await live.notes()).toEqual(["Water the plants", "Feed the cat", "Call home"]);
});

test("follows a formatter which saves again right after", async ({ live }) => {
  for (let i = 0; i < 10; i++) {
    live.write("api/(health).ts", `export const GET = () => "raw ${i}"`);
    await expect.poll(() => live.get("health"), { intervals: [5] }).toEqual([200, `raw ${i}`]);
    live.write("api/(health).ts", `export const GET = () => "formatted ${i}";`);
    await expect.poll(() => live.get("health")).toEqual([200, `formatted ${i}`]);
  }
});

test("follows a branch switched to and back, many files at once", async ({ live }) => {
  const count = 40;
  const parts = Array.from({ length: count }, (_, i) => i);
  const all = (word: string) => {
    for (const i of parts) live.write(`server/part${i}.ts`, `export const part = "${word}";`);
  };

  all("main");
  live.write("api/(parts).ts", `${parts.map(i => `import { part as p${i} } from "../server/part${i}";`).join("\n")}\nexport const GET = () => [...new Set([${parts.map(i => `p${i}`)}])];`);
  await expect.poll(() => live.get("parts")).toEqual([200, ["main"]]);
  await live.add("Feed the cat");

  live.git("init", "-q", "-b", "main");
  live.git("add", ".");
  live.git("commit", "-qm", "main");
  live.git("checkout", "-qb", "topic");
  all("topic");
  live.edit("server/notes.ts", "[...this.list, text]", "[text, ...this.list]");
  live.write("api/(topic).ts", `export const GET = () => "topic";`);
  live.git("add", ".");
  live.git("commit", "-qm", "topic");
  await expect.poll(() => live.get("parts")).toEqual([200, ["topic"]]);

  for (const branch of ["main", "topic", "main"]) {
    live.git("checkout", "-q", branch);
    await expect.poll(() => live.get("parts")).toEqual([200, [branch]]);
    await expect.poll(async () => (await live.get("topic"))[0]).toBe(branch === "topic" ? 200 : 404);
    expect(await live.notes()).toEqual(["Water the plants", "Feed the cat"]);
  }
});

test("lets go of what an edit replaced, however many come", async ({ live }) => {
  const feed = (size: number) => `import { Model } from "@expressive/mvc";
class Feed extends Model {
  rows = new Array(${size}).fill(0);
  protected new() {
    this.get(() => {
      const poll = setInterval(() => void this.rows, 10);
      globalThis.feeds = (globalThis.feeds ?? 0) + 1;
      return () => { globalThis.feeds--; clearInterval(poll); };
    });
  }
}
export const feed = Feed.new();`;

  live.write("server/feed.ts", feed(1_000_000));
  live.write("api/(used).ts", `import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { feed } from "../server/feed";
setFlagsFromString("--expose-gc");
export const GET = () => { runInNewContext("gc")(); return { size: feed.rows.length, feeds: globalThis.feeds, heap: process.memoryUsage().heapUsed / 2 ** 20 }; };`);

  const used = async () => (await live.get("used"))[1] as { size: number; feeds: number; heap: number };

  await expect.poll(async () => (await used()).size).toBe(1_000_000);

  const { heap } = await used();

  for (let i = 1; i <= 25; i++) {
    live.write("server/feed.ts", feed(1_000_000 + i));
    await expect.poll(async () => (await used()).size, { intervals: [20] }).toBe(1_000_000 + i);
  }

  await expect.poll(async () => (await used()).heap - heap).toBeLessThan(30);
  expect((await used()).feeds).toBe(1);
});
