import { command } from "@expressive/cli";
import { beforeEach, expect, it, vi } from "vitest";

import Dev from "./dev";

const runBuild = vi.hoisted(() => vi.fn(async () => true));

vi.mock("../vite/build", () => ({ build: runBuild }));

const out = { log: vi.fn(), error: vi.fn() };
const dev = command(Dev);
const build = (argv: string[]) => dev(["build", ...argv], out);
const ran = () => (runBuild.mock.lastCall as unknown[] as [string, object, unknown]);

beforeEach(() => runBuild.mockClear());

it("will build", async () => {
  expect(await build([])).toBe(0);
  expect(ran()).toEqual([process.cwd(), { pretty: false, env: true, spec: true }, undefined]);
});

it("will build with --pretty", async () => {
  expect(await build(["--pretty"])).toBe(0);
  expect(ran()[1]).toEqual({ pretty: true, env: true, spec: true });
});

it("will build without the OpenAPI document for --no-spec", async () => {
  expect(await build(["--no-spec"])).toBe(0);
  expect(ran()[1]).toMatchObject({ spec: false });
});

it("will not build on an unknown option", async () => {
  expect(await build(["--ugly"])).toBe(2);
  expect(out.error.mock.calls[0][0]).toMatch(/^Unknown option --ugly\./);
  expect(runBuild).not.toHaveBeenCalled();
});

it("will have the bin exit, but where Vite watches", async () => {
  const exits = vi.fn();
  const run = () => dev(["build"], { ...out, [Symbol.for("@expressive/cli#exits")]: exits } as typeof out);

  await run();
  expect(exits).toHaveBeenCalledTimes(1);

  runBuild.mockRejectedValueOnce(new Error("failed"));
  expect(await run()).toBe(1);
  expect(exits).toHaveBeenCalledTimes(2);

  runBuild.mockResolvedValueOnce(false);
  await run();
  expect(exits).toHaveBeenCalledTimes(2);
});
