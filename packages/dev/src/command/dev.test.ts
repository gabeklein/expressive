import { command, flag } from "@expressive/cli";
import { beforeEach, expect, it, vi } from "vitest";

import { Dev, Platform } from ".";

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

  Dev.for(class Web extends Platform {
    name = "@acme/web";
  });

  expect(await dev(["--no-env"], out)).toBe(1);
  expect(out.error).toHaveBeenLastCalledWith(expect.stringMatching(/^Native and Web each show an app's pages/));
  expect(started).not.toHaveBeenCalled();
  expect(runDev).not.toHaveBeenCalled();
});

it("will run on the platform registered, with its options, and run nothing with a second", async () => {
  class Web extends Platform {
    static help = "Web options";
    name = "@acme/web";
    open = flag();
  }

  class Native extends Platform {
    name = "@acme/native";
  }

  Dev.for(Web);
  Dev.for(Web);

  expect(await dev(["--open"], out)).toBe(0);
  expect((runDev.mock.lastCall as unknown[])[2]).toMatchObject({ name: "@acme/web", open: true });
  expect(await dev(["build"], out)).toBe(0);
  expect((runBuild.mock.lastCall as unknown[])[2]).toBeInstanceOf(Web);
  expect(await dev(["--no-html"], out)).toBe(2);
  expect(await dev(["--help"], out)).toBe(0);
  expect(out.log.mock.lastCall![0]).toMatch(/Web options:\n +--open/);

  vi.clearAllMocks();
  Dev.for(Native);

  for (const argv of [[], ["build"]]) {
    expect(await dev(argv, out)).toBe(1);
    expect(out.error).toHaveBeenLastCalledWith("Native and Web each show an app's pages - a project takes one platform, so remove the other packages.");
  }

  expect(runDev).not.toHaveBeenCalled();
  expect(runBuild).not.toHaveBeenCalled();
  expect(await dev(["--help"], out)).toBe(0);
});
