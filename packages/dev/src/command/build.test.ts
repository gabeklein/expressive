import { command } from "@expressive/cli";
import { beforeEach, expect, it, vi } from "vitest";

import { Browser } from "../web";
import Dev from "./dev";

const buildApp = vi.hoisted(() => vi.fn(async () => {}));

vi.mock("../vite/build", () => ({ buildApp }));

const out = { log: vi.fn(), error: vi.fn() };
const dev = command(Dev);
const build = (argv: string[]) => dev(["build", ...argv], out);
const ran = () => (buildApp.mock.lastCall as unknown[] as [string, object, Browser]);

beforeEach(() => buildApp.mockClear());

it("will build", async () => {
  expect(await build([])).toBe(0);
  expect(ran()).toEqual([process.cwd(), { pretty: false, env: true }, expect.any(Browser)]);
  expect(ran()[2].html).toBe(true);
});

it("will build without prerendering on --no-html", async () => {
  expect(await build(["--no-html"])).toBe(0);
  expect(ran()[2].html).toBe(false);
});

it("will build with --pretty", async () => {
  expect(await build(["--pretty"])).toBe(0);
  expect(ran()[1]).toEqual({ pretty: true, env: true });
});

it("will not build on an unknown option", async () => {
  expect(await build(["--ugly"])).toBe(2);
  expect(out.error.mock.calls[0][0]).toMatch(/^Unknown option --ugly\./);
  expect(buildApp).not.toHaveBeenCalled();
});
