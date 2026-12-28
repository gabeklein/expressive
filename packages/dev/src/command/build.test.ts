import { command } from "@expressive/cli";
import { beforeEach, expect, it, vi } from "vitest";

import Dev from "./dev";

const runBuild = vi.hoisted(() => vi.fn(async () => {}));

vi.mock("../vite/build", () => ({ runBuild }));

const out = { log: vi.fn(), error: vi.fn() };
const dev = command(Dev);
const build = (argv: string[]) => dev(["build", ...argv], out);
const ran = () => (runBuild.mock.lastCall as unknown[] as [string, object, unknown]);

beforeEach(() => runBuild.mockClear());

it("will build", async () => {
  expect(await build([])).toBe(0);
  expect(ran()).toEqual([process.cwd(), { pretty: false, env: true }, undefined]);
});

it("will build with --pretty", async () => {
  expect(await build(["--pretty"])).toBe(0);
  expect(ran()[1]).toEqual({ pretty: true, env: true });
});

it("will not build on an unknown option", async () => {
  expect(await build(["--ugly"])).toBe(2);
  expect(out.error.mock.calls[0][0]).toMatch(/^Unknown option --ugly\./);
  expect(runBuild).not.toHaveBeenCalled();
});
