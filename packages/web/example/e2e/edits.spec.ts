import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { test as base, expect } from "./fixture";

const ROOT = join(import.meta.dirname, "..");

/** A copy of this example under its own `expressive dev`, to edit while it runs. */
interface Live {
  url: string;
  /** The status and body a route answers. */
  get(path: string): Promise<unknown[]>;
  read(file: string): string;
  edit(file: string, from: string, to: string): void;
  write(file: string, text: string): void;
  /** What the terminal says since `mark`, or since it started. */
  said(): string;
  mark(): void;
}

const test = base.extend<{ live: Live }>({
  live: async ({}, use) => {
    mkdirSync(join(ROOT, ".live"), { recursive: true });

    const dir = mkdtempSync(join(ROOT, ".live/app-"));
    const read = (file: string) => readFileSync(join(dir, file), "utf8");
    const write = (file: string, text: string) => writeFileSync(join(dir, file), text);

    for (const each of ["index.ts", "tally.d.ts", "api", "app", "server", "shared"]) cpSync(join(ROOT, each), join(dir, each), { recursive: true });

    write("package.json", `{ "type": "module" }`);
    write("api/(entries).ts", `import { Current } from "@expressive/web/server";
import { Entry } from "./journal";
export const GET = async () => (await Entry.load()).map(entry => entry.text);
export const POST = async () => ({ id: await Entry.insert({ tag: "all", text: await Current.get().text() }).then(row => row.id) });`);

    const probe = createServer().listen(0);
    const port = await new Promise<number>(resolve => probe.on("listening", () => resolve((probe.address() as { port: number }).port)));

    await new Promise(resolve => probe.close(resolve));

    let output = "";
    const url = `http://localhost:${port}`;
    const app = spawn(process.execPath, [join(ROOT, "../dist/cli.js"), "dev", "--port", String(port)], { cwd: dir, env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" }, stdio: "pipe" });

    for (const stream of [app.stdout, app.stderr]) stream.on("data", data => (output += data));

    try {
      await expect(async () => expect((await fetch(`${url}/api/hello`)).status).toBe(200)).toPass();
      await use({
        url,
        read,
        write,
        said: () => output,
        mark: () => void (output = ""),
        get: async at => {
          const reply = await fetch(`${url}/api/${at}`);
          const text = await reply.text();

          return [reply.status, reply.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text];
        },
        edit(file, from, to) {
          const text = read(file);

          expect(text).toContain(from);
          write(file, text.replace(from, to));
        },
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

const notes = (extra = "", file = "") => `import { SQLiteConnection, str, num, Type } from "@expressive/sql";
export class Note extends Type { text = str(); ${extra} }
await SQLiteConnection.new([Note]${file && `, "${file}"`});`;

const NOTES = `import { Note } from "../server/note";
export const GET = async () => (await Note.load()).map(({ id, ...note }) => ({ ...note }));`;

const journal = async (page: Page, url: string) => {
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();

  await page.goto(`${url}/journal`);
  await page.locator("#root:not([data-prerender])").waitFor({ state: "attached" });
  await page.evaluate(() => void Object.assign(window, { stayed: true }));
  await click("Add");
  await expect(page.locator("output")).toHaveText("Entry: Dune #1 dated");

  return { click, stayed: () => page.evaluate(() => "stayed" in window) };
};

test("keeps a page and its rows while the server functions it calls are edited, broken and fixed", async ({ page, live }) => {
  const { click, stayed } = await journal(page, live.url);

  live.edit("api/journal.ts", "Novels", "Poems");
  await expect.poll(live.said).toContain("ran again api/journal.ts");
  await click("Shelve");
  await expect(page.locator("aside")).toHaveText("Poems");
  await expect(page.locator("ol li")).toHaveText(["Dune"]);

  live.edit("api/journal.ts", "export async function shelve", "export async function = shelve");
  await expect.poll(live.said).toContain("no longer runs");
  live.mark();
  live.edit("api/journal.ts", "export async function = shelve", "export async function shelve");
  await expect.poll(live.said).toContain("ran again api/journal.ts");

  await click("Edit");
  await expect(page.locator("#root p")).toHaveText("Entry: Emma");
  expect(await stayed()).toBe(true);
});

test("applies a table's rule as edited to the page open, its rows kept", async ({ page, live }) => {
  const { click, stayed } = await journal(page, live.url);

  live.edit("api/journal.ts", "static read() {\n    return true;", `static read() {\n    return { text: "Emma" };`);
  await expect.poll(live.said).toContain("ran again api/journal.ts");
  await click("List");
  await expect(page.locator("output")).toHaveText("");

  live.mark();
  live.edit("api/journal.ts", `return { text: "Emma" };`, "return true;");
  await expect.poll(live.said).toContain("ran again api/journal.ts");
  await click("List");
  await expect(page.locator("output")).toHaveText("Entry: Dune (same first)");
  expect(await stayed()).toBe(true);
});

test("gives a page the functions a server file gains", async ({ page, live }) => {
  await journal(page, live.url);

  live.write("api/journal.ts", `${live.read("api/journal.ts")}\nexport async function motto() { return "Read on"; }`);
  live.edit("app/(journal)/index.tsx", "byline, latest", "byline, latest, motto");
  live.edit("app/(journal)/index.tsx", "async sealed() {", "async sealed() {\n    this.shown = await motto();\n    return;");
  await expect(async () => {
    await page.getByRole("button", { name: "Sealed" }).click();
    await expect(page.locator("output")).toHaveText("Read on", { timeout: 500 });
  }).toPass();
});

test("keeps in-memory rows as a table gains a column, and one of its own", async ({ live }) => {
  const post = (text: string) => fetch(`${live.url}/api/entries`, { method: "POST", body: text }).then(reply => reply.json());

  expect(await post("Dune")).toEqual({ id: 1 });
  live.edit("api/journal.ts", "  text = str();\n  written", `  text = str();\n  mood = str({ fallback: "calm" });\n  written`);
  live.write("api/(moods).ts", `import { Entry } from "./journal";\nexport const GET = async () => (await Entry.load()).map(({ text, mood }) => ({ text, mood }));`);
  await expect.poll(() => live.get("moods")).toEqual([200, [{ text: "Dune", mood: "calm" }]]);
  expect(await post("Emma")).toEqual({ id: 2 });
  expect(await live.get("moods")).toEqual([200, [{ text: "Emma", mood: "calm" }, { text: "Dune", mood: "calm" }]]);
});

test("keeps rows of a SQLite in memory as a column comes and goes", async ({ live }) => {
  live.write("server/note.ts", notes());
  live.write("api/(notes).ts", NOTES);
  live.write("api/(add).ts", `import { Note } from "../server/note";\nexport const GET = async () => (await Note.insert({ text: "Dune" })).id;`);
  await expect.poll(() => live.get("notes")).toEqual([200, []]);
  expect(await live.get("add")).toEqual([200, 1]);

  live.write("server/note.ts", notes("stars = num({ fallback: 3 });"));
  await expect.poll(() => live.get("notes")).toEqual([200, [{ text: "Dune", stars: 3 }]]);
  expect(await live.get("add")).toEqual([200, 2]);

  live.write("server/note.ts", notes());
  await expect.poll(() => live.get("notes")).toEqual([200, [{ text: "Dune" }, { text: "Dune" }]]);

  live.write("server/note.ts", notes("author = str();"));
  await expect.poll(() => live.get("notes")).toEqual([200, []]);
  await expect.poll(live.said).toContain("SQLiteConnection starts empty after an edit");
});

test("adds a column to a SQLite file as its table gains one", async ({ live }) => {
  live.write("server/note.ts", notes("", "app.db"));
  live.write("api/(notes).ts", NOTES);
  live.write("api/(add).ts", `import { Note } from "../server/note";\nexport const GET = async () => (await Note.insert({ text: "Dune" })).id;`);
  await expect.poll(() => live.get("notes")).toEqual([200, []]);
  await live.get("add");
  live.write("server/note.ts", notes("stars = num({ fallback: 3 });", "app.db"));
  await expect.poll(() => live.get("notes")).toEqual([200, [{ text: "Dune", stars: 3 }]]);
});
