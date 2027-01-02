import { expect, it, onTestFinished, vi } from "vitest";

import { fixture } from "../../test.setup";
import { describeProject } from "./project";

const ROUTE = "export const GET = () => 'hi' as string;";

const paths = async (files: Record<string, string>) => Object.keys((await describeProject(fixture({ "api/(hi).ts": ROUTE, ...files })))!.document.paths as object);

it("will describe a project under its Vite config's base", async () => {
  vi.stubEnv("NODE_ENV", "");
  onTestFinished(() => void vi.unstubAllEnvs());

  expect(await paths({})).toEqual(["/api/hi"]);
  expect(await paths({ "vite.config.ts": "export default {};" })).toEqual(["/api/hi"]);
  expect(await paths({ "vite.config.ts": `export default { base: "/shop/" };` })).toEqual(["/shop/api/hi"]);
  expect(await paths({ "vite.config.ts": `export default { base: "https://cdn.example.com/" };` })).toEqual(["/api/hi"]);
});

it("will give none without a route to list", async () => {
  expect(await describeProject(fixture({}))).toBeUndefined();
  expect(await describeProject(fixture({ "api/hi.ts": "export async function hi() {}" }, ""))).toBeUndefined();
  expect(await describeProject(fixture({ "api/(hi).ts": `/** @internal */\n${ROUTE}` }))).toBeUndefined();
});

it("will refuse routes the server refuses", async () => {
  await expect(paths({ "api/hi/index.ts": "export default 1;", "api/hi.ts": "export async function hi() {}", "api/[a].ts": ROUTE, "api/[b].ts": ROUTE })).rejects.toThrow("api/");
});
