import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { command } from "@expressive/cli";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Dev } from ".";

const runDev = vi.hoisted(() => vi.fn(async () => {}));
const runBuild = vi.hoisted(() => vi.fn(async () => {}));

vi.mock("../vite/dev", () => ({ runDev }));
vi.mock("../vite/build", () => ({ build: runBuild }));

const out = { log: vi.fn(), error: vi.fn() };
const dev = command(Dev);

beforeEach(() => {
  vi.clearAllMocks();
});

it("will run the dev server", async () => {
  expect(await dev([], out)).toBe(0);
  expect(runDev).toHaveBeenCalledWith(process.cwd(), { inspect: true, port: undefined, env: true }, undefined);
  expect(runBuild).not.toHaveBeenCalled();
});

it("will run without the relay for --no-inspect", async () => {
  expect(await dev(["--no-inspect"], out)).toBe(0);
  expect(runDev).toHaveBeenCalledWith(process.cwd(), { inspect: false, port: undefined, env: true }, undefined);
});

it("will pass --port to the dev server", async () => {
  expect(await dev(["-p", "5180"], out)).toBe(0);
  expect(runDev).toHaveBeenCalledWith(process.cwd(), { inspect: true, port: 5180, env: true }, undefined);
});

it("will refuse a port out of range", async () => {
  expect(await dev(["--port", "-1"], out)).not.toBe(0);
  expect(await dev(["--port", "70000"], out)).not.toBe(0);
  expect(runDev).not.toHaveBeenCalled();
});

it("will skip .env files for --no-env", async () => {
  expect(await dev(["--no-env"], out)).toBe(0);
  expect(runDev).toHaveBeenCalledWith(process.cwd(), { inspect: true, port: undefined, env: false }, undefined);

  expect(await dev(["build", "--no-env"], out, "expressive dev")).toBe(0);
  expect(runBuild).toHaveBeenCalledWith(process.cwd(), { pretty: false, env: false }, undefined);
});

it("will return 1 with the message of a failure", async () => {
  runDev.mockRejectedValueOnce(new Error("broke"));

  expect(await dev([], out)).toBe(1);
  expect(out.error).toHaveBeenCalledWith("broke");
});

it("will build as a subcommand", async () => {
  expect(await dev(["build", "--pretty"], out, "expressive dev")).toBe(0);
  expect(runBuild).toHaveBeenCalledWith(process.cwd(), { pretty: true, env: true }, undefined);
  expect(runDev).not.toHaveBeenCalled();
});

it("will list build in help", async () => {
  expect(await dev(["--help"], out, "expressive dev")).toBe(0);
  expect(out.log.mock.calls[0][0]).toMatch(/^Usage: expressive dev \[options\] \[command\]\n[^]*build +Build for production/);
});

it("will leave dev to a platform with its own server, and refuse flags it can't take", async () => {
  vi.resetModules();

  const { command } = await import("@expressive/cli");
  const { Dev, Platform } = await import(".");
  const started = vi.fn(async (_options: { port?: number }) => {});

  Dev.for(class Native extends Platform {
    name = "@acme/native";
    dev = started;
  });

  const dev = command(Dev);

  expect(await dev(["-p", "5180"], out)).toBe(0);
  expect(started).toHaveBeenLastCalledWith({ port: 5180 });
  expect(await dev([], out)).toBe(0);
  expect(started).toHaveBeenLastCalledWith({ port: undefined });

  started.mockRejectedValueOnce(new Error("no simulator"));
  expect(await dev([], out)).toBe(1);
  expect(out.error).toHaveBeenLastCalledWith("no simulator");

  started.mockClear();

  for (const [argv, refused] of [[["--no-inspect"], "--no-inspect"], [["--no-env"], "--no-env"], [["--no-env", "--no-inspect"], "--no-inspect or --no-env"]] as const) {
    expect(await dev([...argv], out)).toBe(1);
    expect(out.error).toHaveBeenLastCalledWith(`@acme/native runs its own dev server, which doesn't take ${refused}.`);
  }

  expect(started).not.toHaveBeenCalled();
  expect(runDev).not.toHaveBeenCalled();
});

describe("platforms", () => {
  let dir: string;

  const write = (file: string, source: string) => writeFileSync(join(dir, file), source);
  const started = vi.fn();
  const given = () => (runDev.mock.lastCall as unknown[])[2];

  async function setup() {
    vi.resetModules();

    const { command, flag } = await import("@expressive/cli");
    const { Dev, Platform } = await import(".");

    class Web extends Platform {
      static help = "Web options";
      name = "@acme/web";
      open = flag();
    }

    class Native extends Platform {
      name = "@acme/native";
      tablet = flag();
      new = started;
    }

    return { Dev, Web, Native, run: (...argv: string[]) => command(Dev)(argv, out) };
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "dev-"));
    mkdirSync(join(dir, "app"));
    vi.spyOn(process, "cwd").mockReturnValue(dir);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it("will run on the one registered, with its options, whatever index.ts imports", async () => {
    const { Dev, Web, run } = await setup();

    Dev.for(Web);
    Dev.for(Web);
    write("index.ts", `import { config } from "@expressive/dev";\nexport default config({});`);

    expect(await run("--open")).toBe(0);
    expect(given()).toMatchObject({ name: "@acme/web", open: true });
    expect(await run("build")).toBe(0);
    expect((runBuild.mock.lastCall as unknown[])[2]).toBeInstanceOf(Web);
    expect(await run("--no-html")).toBe(2);
    expect(await run("--help")).toBe(0);
    expect(out.log.mock.lastCall![0]).toMatch(/Web options:\n +--open/);
  });

  it("will run on the one index.ts imports from, without running it", async () => {
    const { Dev, Web, Native, run } = await setup();

    Dev.for(Web);
    Dev.for(Native);
    write("index.ts", `import type { Env } from "@acme/web";\nimport { config } from "@acme/native";\n\nexport default config({ port: 1 as number });\nthrow new Error("ran");`);

    expect(await run("--tablet")).toBe(0);
    expect(given()).toMatchObject({ name: "@acme/native", tablet: true });
    expect(await run("build")).toBe(0);
    expect((runBuild.mock.lastCall as unknown[])[2]).toBeInstanceOf(Native);
    expect(await run("--open")).toBe(2);

    write("index.ts", `export { settings as default } from "@acme/web";`);
    expect(await run("--open")).toBe(0);
    expect(given()).toBeInstanceOf(Web);
  });

  it("will run nothing where index.ts names none of several, or two", async () => {
    const { Dev, Web, Native, run } = await setup();

    Dev.for(Web);
    Dev.for(Native);

    const fails = async (reason: string) => {
      for (const argv of [[], ["build"]]) {
        expect(await run(...argv)).toBe(1);
        expect(out.error).toHaveBeenLastCalledWith(expect.stringContaining(`@acme/native and @acme/web are both installed, and index.ts ${reason}.`));
        expect(out.error.mock.lastCall![0]).toContain('import { config } from "@acme/native"; // or "@acme/web"');
      }
    };

    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});

    await fails("names neither");
    expect(warned).not.toHaveBeenCalled();
    expect(started).not.toHaveBeenCalled();
    expect(await run("--help")).toBe(0);
    expect(out.log.mock.lastCall![0]).toContain("names neither");

    write("index.ts", `import { config } from "@expressive/dev";\nimport("@acme/web");\nexport default config({});`);
    await fails("names neither");

    write("index.ts", `import { config } from "@acme/web";\nimport { env } from "@acme/native";\nexport default config({ port: env.PORT });`);
    await fails("imports from both");

    expect(runDev).not.toHaveBeenCalled();
    expect(runBuild).not.toHaveBeenCalled();
  });

  it("will serve api/ alone without one, unless index.ts names it", async () => {
    const { Dev, Web, Native, run } = await setup();

    Dev.for(Web);
    Dev.for(Native);
    rmSync(join(dir, "app"), { recursive: true });
    mkdirSync(join(dir, "api"));

    expect(await run()).toBe(0);
    expect(given()).toBeUndefined();

    write("index.ts", `import { config } from "@acme/web";\nexport default config({});`);
    expect(await run()).toBe(0);
    expect(given()).toBeInstanceOf(Web);
  });
});
