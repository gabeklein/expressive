import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { offerGuides } from "./guides";

const MVC = "node_modules/@expressive/mvc/skills/expressive-mvc/SKILL.md";
const WEB = "node_modules/@expressive/web/skills/expressive-web/app.md";
const DOCS = new URL("../../../../website/app/(mvc)/getting-started.mdx", import.meta.url);

const documented = /```md\n(Before working with[^]*?)```/.exec(readFileSync(DOCS, "utf8"))![1];
const withoutWeb = documented.split("\n").slice(0, 2).join("\n") + "\n";

let base: string;
let root: string;
let stdin: PassThrough & { isTTY?: boolean };
let stdout: PassThrough & { isTTY?: boolean };
let asked: string;
let log: ReturnType<typeof vi.spyOn>;

const real = { stdin: Object.getOwnPropertyDescriptor(process, "stdin")!, stdout: Object.getOwnPropertyDescriptor(process, "stdout")! };

beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), "expressive-guides-")));
  root = join(base, "app");
  asked = "";
  stdin = Object.assign(new PassThrough(), { isTTY: true });
  stdout = Object.assign(new PassThrough(), { isTTY: true });
  stdout.on("data", text => (asked += text));
  log = vi.spyOn(console, "log").mockImplementation(() => {});

  Object.defineProperty(process, "stdin", { configurable: true, value: stdin });
  Object.defineProperty(process, "stdout", { configurable: true, value: stdout });
  vi.stubEnv("CI", "");
  vi.stubEnv("HOME", join(base, "home"));
  write("app/.git/HEAD");
  write(`app/${MVC}`);
  write(`app/${WEB}`);
});

afterEach(() => {
  Object.defineProperty(process, "stdin", real.stdin);
  Object.defineProperty(process, "stdout", real.stdout);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  log.mockRestore();
  rmSync(base, { recursive: true });
});

function write(file: string, text = "") {
  mkdirSync(dirname(join(base, file)), { recursive: true });
  writeFileSync(join(base, file), text);
}

const read = (file: string) => readFileSync(join(base, file), "utf8");
const printed = () => log.mock.calls.join("\n");

async function start(answer?: string, at = root) {
  const done = offerGuides(at, join(at, "node_modules/.vite"));

  if (answer !== undefined) stdin.write(`${answer}\n`);
  await done;
}

it("will create AGENTS.md with the lines the docs give", async () => {
  await start("y");

  expect(asked).toContain("Create AGENTS.md with a note saying where they are? (y/N) ");
  expect(read("app/AGENTS.md")).toBe(documented);
  expect(printed()).toBe("  Created AGENTS.md.");

  asked = "";
  await start();
  expect(asked).toBe("");
});

it("will leave out an app's guide without @expressive/web", async () => {
  rmSync(join(base, "app/node_modules/@expressive/web"), { recursive: true });
  await start("YES");

  expect(read("app/AGENTS.md")).toBe(withoutWeb);
});

it.each([
  ["a final newline", "# Rules\n", "# Rules\n\n", "\n"],
  ["no final newline", "# Rules", "# Rules\n\n", "\n"],
  ["CRLF", "# Rules\r\nOne", "# Rules\r\nOne\r\n\r\n", "\r\n"],
  ["no content", "", "", "\n"],
])("will append to a file with %s", async (_, before, kept, end) => {
  write("app/CLAUDE.md", before);
  await start("y");

  expect(asked).toContain("Add a note to CLAUDE.md saying");
  expect(read("app/CLAUDE.md")).toBe(kept + documented.replaceAll("\n", end));
  expect(printed()).toBe("  Updated CLAUDE.md.");
  expect(existsSync(join(root, "AGENTS.md"))).toBe(false);
});

it("will add to .claude/CLAUDE.md over a new AGENTS.md, which Claude Code would not read beside it", async () => {
  write("app/.claude/CLAUDE.md", "# Rules\n");
  await start("y");

  expect(read("app/.claude/CLAUDE.md")).toBe(`# Rules\n\n${documented}`);
  expect(printed()).toBe("  Updated .claude/CLAUDE.md.");
  expect(existsSync(join(root, "AGENTS.md"))).toBe(false);
});

it("will write through a symlink, naming the file it changes", async () => {
  write("shared/rules.md", "# Rules\n");
  symlinkSync("../shared/rules.md", join(root, "AGENTS.md"));
  await start("y");

  expect(asked).toContain("Add a note to ../shared/rules.md saying");
  expect(lstatSync(join(root, "AGENTS.md")).isSymbolicLink()).toBe(true);
  expect(read("shared/rules.md")).toBe(`# Rules\n\n${documented}`);
});

it("will print the lines where the file can't be written", async () => {
  write("app/AGENTS.md", "# Rules\n");
  chmodSync(join(root, "AGENTS.md"), 0o444);
  await start("y");

  expect(read("app/AGENTS.md")).toBe("# Rules\n");
  expect(printed()).toContain("Could not write AGENTS.md: EACCES");
  expect(printed()).toContain(documented);
});

it("will prefer the nearest AGENTS.md up to the repository, with paths from it", async () => {
  const site = join(root, "apps/site");

  write(`app/apps/site/${WEB}`);
  write("app/apps/site/CLAUDE.md");
  write("app/AGENTS.md", "# Rules\n");
  write("AGENTS.md", `Read ${MVC}`);
  await start("y", site);

  expect(asked).toContain("Add a note to ../../AGENTS.md saying");
  expect(read("app/AGENTS.md")).toBe(`# Rules\n\n${withoutWeb}For an app on \`@expressive/web\`, read \`apps/site/${WEB}\` alone instead.\n`);
});

it("will name a guide installed above the file", async () => {
  write("app/apps/site/package.json");
  await start("y", join(root, "apps/site"));

  expect(read("app/apps/site/AGENTS.md")).toBe(documented.replace("node_modules", "../../node_modules"));
});

it("will stay in the project's folder outside a repository", async () => {
  rmSync(join(root, ".git"), { recursive: true });
  write("AGENTS.md", `Read ${MVC}`);
  await start("y");

  expect(read("app/AGENTS.md")).toBe(documented);
});

it.each(["", "n", "No"])("will remember %j as a no until the cache is cleared", async answer => {
  await start(answer);
  expect(printed()).toBe("  Left as it is. This project won't be asked again.");
  expect(existsSync(join(root, "AGENTS.md"))).toBe(false);

  asked = "";
  log.mockClear();

  for (const isTTY of [true, false]) {
    Object.assign(stdin, { isTTY });
    await start();
  }

  expect(asked + printed()).toBe("");

  stdin.isTTY = true;
  rmSync(join(root, "node_modules/.vite"), { recursive: true });
  await start("n");
  expect(asked).toContain("(y/N)");
});

it("will go on where a no can't be kept", async () => {
  write("app/node_modules/.vite");
  await start("n");

  expect(printed()).toContain("Left as it is, to be asked again: E");
});

it("will take any other answer, such as a Vite shortcut, as none", async () => {
  await start("r");

  expect(printed()).toBe(`  Skipped. The next start asks again.\n\n  Coding agents: read ${WEB} before working on this project.`);
  expect(existsSync(join(root, "node_modules/.vite"))).toBe(false);
  expect(existsSync(join(root, "AGENTS.md"))).toBe(false);
});

it("will stop waiting for an answer", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  const done = start();

  vi.advanceTimersByTime(30_000);
  await done;
  expect(printed()).toContain(`Skipped. The next start asks again.\n\n  Coding agents: read ${WEB}`);
  expect(existsSync(join(root, "node_modules/.vite"))).toBe(false);
});

it.each(["stdin", "stdout"] as const)("will only print the guide to read where %s is no terminal", async stream => {
  Object.assign(process[stream], { isTTY: undefined });
  await start();

  expect(printed()).toBe(`\n  Coding agents: read ${WEB} before working on this project.`);
  expect(asked).toBe("");
  expect(existsSync(join(root, "AGENTS.md"))).toBe(false);

  log.mockClear();
  rmSync(join(base, "app/node_modules/@expressive/web"), { recursive: true });
  await start();
  expect(printed()).toBe(`\n  Coding agents: read ${MVC} before working on this project.`);
});

it.each([
  ["AGENTS.md names a guide", `app/AGENTS.md`, `Read ${MVC}`],
  ["CLAUDE.md names a guide", `app/CLAUDE.md`, "Read `node_modules/@expressive/<pkg>/skills/`"],
  [".claude/CLAUDE.md names a guide", "app/.claude/CLAUDE.md", `Read ${MVC}`],
  ["the skill is installed for Claude Code", "app/.claude/skills/expressive/SKILL.md", ""],
  ["the skill is installed for other agents", "app/.agents/skills/expressive/SKILL.md", ""],
  ["the skill is installed for every project", "home/.claude/skills/expressive/SKILL.md", ""],
])("will do nothing where %s", async (_, file, text) => {
  write(file, text);

  for (const isTTY of [true, false]) {
    Object.assign(stdin, { isTTY });
    await start();
  }

  expect(asked + printed()).toBe("");
});

it("will do nothing in CI, or with no guides installed", async () => {
  vi.stubEnv("CI", "true");
  await start();

  vi.stubEnv("CI", "");
  rmSync(join(root, "node_modules"), { recursive: true });
  await start();

  expect(asked + printed()).toBe("");
});
