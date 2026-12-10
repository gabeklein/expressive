import { afterEach, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { routeModules } from "./modules";

const PACKAGES = fileURLToPath(new URL("../../../", import.meta.url));
const SOURCES = {
  alias: [
    { find: /^@expressive\/(?!dev\/(?:fetch|node)$)([^/]+)$/, replacement: `${PACKAGES}$1/src` },
    { find: /^@expressive\/(?!dev\/(?:fetch|node)$)([^/]+)\/(.+)$/, replacement: `${PACKAGES}$1/src/$2` },
    { find: /^~\/(.*)$/, replacement: "/lib/$1" },
  ],
};

const dirs: string[] = [];

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "modules-"));
  dirs.push(root);

  for (const [file, source] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), source);
  }

  return root;
}

it("will import route modules in Node with the app's aliases, api/ and the built server app left empty", async () => {
  const root = project({
    "lib/shared.ts": "export const shared = 'shared';",
    "api/room.ts": "throw new Error('server code ran');",
    "app/(room).tsx": `
      import { Route } from "@expressive/dev";
      import app from "@expressive/dev/fetch";
      import { enter } from "../api/room";
      import { shared } from "~/shared";
      export default class Room extends Route {
        params = { id: "" };
        label = shared;
        render() { return <h1>{String(enter)} {String(app)}</h1>; }
      }
    `,
    "app/(broke).tsx": "throw new Error('broke'); export default () => null;",
  });
  const modules = routeModules(root, SOURCES);
  const [room, broke] = await modules.load([join(root, "app/(room).tsx"), join(root, "app/(broke).tsx")]);
  const Room = (room as { module: { default: new () => { label: string; params: object } } }).module.default;

  expect(new Room()).toMatchObject({ label: "shared", params: { id: "" } });
  expect((broke as { error: Error }).error.message).toBe("broke");
  expect([...await modules.exports("export const a = 1; export default 2;", "/x.ts")]).toEqual(["a", "default"]);
});
