import { command, flag } from "@expressive/cli";
import { beforeEach, expect, it, vi } from "vitest";

import { Dev, Platform } from ".";
import { Browser } from "../web";

const runDev = vi.hoisted(() => vi.fn(async () => {}));
const buildApp = vi.hoisted(() => vi.fn(async () => {}));

vi.mock("../vite/dev", () => ({ runDev }));
vi.mock("../vite/build", () => ({ buildApp }));

const out = { log: vi.fn(), error: vi.fn() };
const dev = command(Dev);

beforeEach(() => {
  vi.clearAllMocks();
});

it("will run the dev server", async () => {
  expect(await dev([], out)).toBe(0);
  expect(runDev).toHaveBeenCalledWith(process.cwd(), { inspect: true, port: undefined, env: true }, expect.any(Browser));
  expect(buildApp).not.toHaveBeenCalled();
});

it("will run without the relay for --no-inspect", async () => {
  expect(await dev(["--no-inspect"], out)).toBe(0);
  expect(runDev).toHaveBeenCalledWith(process.cwd(), { inspect: false, port: undefined, env: true }, expect.any(Browser));
});

it("will pass --port to the dev server", async () => {
  expect(await dev(["-p", "5180"], out)).toBe(0);
  expect(runDev).toHaveBeenCalledWith(process.cwd(), { inspect: true, port: 5180, env: true }, expect.any(Browser));
});

it("will refuse a port out of range", async () => {
  expect(await dev(["--port", "-1"], out)).not.toBe(0);
  expect(await dev(["--port", "70000"], out)).not.toBe(0);
  expect(runDev).not.toHaveBeenCalled();
});

it("will skip .env files for --no-env", async () => {
  expect(await dev(["--no-env"], out)).toBe(0);
  expect(runDev).toHaveBeenCalledWith(process.cwd(), { inspect: true, port: undefined, env: false }, expect.any(Browser));

  expect(await dev(["build", "--no-env"], out, "expressive dev")).toBe(0);
  expect(buildApp).toHaveBeenCalledWith(process.cwd(), { pretty: false, env: false }, expect.any(Browser));
});

it("will return 1 with the message of a failure", async () => {
  runDev.mockRejectedValueOnce(new Error("broke"));

  expect(await dev([], out)).toBe(1);
  expect(out.error).toHaveBeenCalledWith("broke");
});

it("will build as a subcommand", async () => {
  expect(await dev(["build", "--pretty"], out, "expressive dev")).toBe(0);
  expect(buildApp).toHaveBeenCalledWith(process.cwd(), { pretty: true, env: true }, expect.any(Browser));
  expect(runDev).not.toHaveBeenCalled();
});

it("will list build in help", async () => {
  expect(await dev(["--help"], out, "expressive dev")).toBe(0);
  expect(out.log.mock.calls[0][0]).toMatch(/^Usage: expressive dev \[options\] \[command\]\n[^]*build +Build for production/);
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
  expect((buildApp.mock.lastCall as unknown[])[2]).toBeInstanceOf(Web);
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
  expect(buildApp).not.toHaveBeenCalled();
  expect(await dev(["--help"], out)).toBe(0);
});
