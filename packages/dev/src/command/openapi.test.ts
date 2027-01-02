import { command } from "@expressive/cli";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";

import { fixture } from "../../test.setup";
import Dev from "./dev";

const out = { log: vi.fn(), error: vi.fn() };
const openapi = (...argv: string[]) => command(Dev)(["openapi", ...argv], out);

it("will write the document, and say what it left open", async () => {
  const root = fixture({ "api/(hi).ts": "export const GET = () => 1 as any;", "sub/keep": "" });
  const log = vi.spyOn(console, "log").mockImplementation(() => {});

  vi.spyOn(process, "cwd").mockReturnValue(root);

  expect(await openapi()).toBe(0);
  expect(JSON.parse(readFileSync(join(root, "openapi.json"), "utf8"))).toMatchObject({ openapi: "3.1.0", paths: { "/api/hi": { get: {} } } });
  expect(log).toHaveBeenLastCalledWith("Wrote openapi.json. Left open:\n  GET /api/hi: a reply of no known type");

  const clean = fixture({ "api/(hi).ts": "export const GET = () => 1 as number;", "sub/keep": "" });

  vi.spyOn(process, "cwd").mockReturnValue(clean);

  expect(await openapi("sub/api.json")).toBe(0);
  expect(log).toHaveBeenLastCalledWith("Wrote sub/api.json.");
  vi.restoreAllMocks();
});
