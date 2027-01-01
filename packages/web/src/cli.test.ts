import { command } from "@expressive/cli";
import { beforeEach, expect, it, vi } from "vitest";

import { Web } from "./web";

const main = vi.hoisted(() => vi.fn((_meta: unknown, Type: unknown) => Type));
const runBuild = vi.hoisted(() => vi.fn(async (..._: unknown[]) => {}));

vi.mock("@expressive/cli", async (actual) => ({ ...(await actual<object>()), main }));
vi.mock("../../dev/src/vite/build", () => ({ build: runBuild }));

const out = { log: vi.fn(), error: vi.fn() };

beforeEach(() => vi.clearAllMocks());

it("will show pages on the web, as the same expressive dev", async () => {
  const { default: Dev } = await import("./cli");
  const dev = command(Dev);

  expect(Dev).toBe((await import("@expressive/dev/command")).Dev);
  expect(main).toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringMatching(/web\/src\/cli\.ts$/) }), Dev, { as: "expressive", name: "dev" });

  expect(await dev(["build"], out)).toBe(0);
  expect(runBuild.mock.lastCall![2]).toBeInstanceOf(Web);
  expect(runBuild.mock.lastCall![2]).toMatchObject({ name: "@expressive/web", html: true });

  expect(await dev(["build", "--no-html"], out)).toBe(0);
  expect(runBuild.mock.lastCall![2]).toMatchObject({ html: false });
});
