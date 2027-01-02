import { command } from "@expressive/cli";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";

import { fixture } from "../../test.setup";
import Dev from "./dev";

const out = { log: vi.fn(), error: vi.fn() };
const spec = (...argv: string[]) => command(Dev)(["build", "spec", ...argv], out);

const within = (files: Record<string, string>) => {
  const root = fixture(files);

  vi.spyOn(process, "cwd").mockReturnValue(root);

  return root;
};

it("will write only the document, and say what it left open", async () => {
  onTestFinished(() => void vi.restoreAllMocks());

  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const root = within({ "api/(hi).ts": "export const GET = () => 1 as any;" });

  expect(await spec()).toBe(0);
  expect(JSON.parse(readFileSync(join(root, "dist/openapi.json"), "utf8"))).toMatchObject({ openapi: "3.1.0", paths: { "/api/hi": { get: {} } } });
  expect(log).toHaveBeenLastCalledWith("Wrote dist/openapi.json. Left open:\n  GET /api/hi: a reply of no known type");

  within({ "api/(hi).ts": "export const GET = () => 1 as number;" });

  expect(await spec("sub/api.json")).toBe(0);
  expect(log).toHaveBeenLastCalledWith("Wrote sub/api.json.");
});

it("will fail where no route is to be described", async () => {
  onTestFinished(() => void vi.restoreAllMocks());
  within({});

  expect(await spec()).toBe(1);
  expect(out.error).toHaveBeenLastCalledWith(expect.stringContaining("No routes in api/ to describe."));
});
