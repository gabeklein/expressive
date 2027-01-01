import { expect, it } from "vitest";

import { scanExports, scanImports } from "./scan";

it("will list a module's exports and whether its default is a class", async () => {
  const scan = (source: string) => scanExports(source, "/app/index.tsx");

  expect(await scan("export default class Room {}; export const x = 1;")).toEqual({ exports: ["default", "x"], classDefault: true });
  expect(await scan("export default () => <main />;")).toEqual({ exports: ["default"], classDefault: false });
  expect(await scan("export default function Frame() { return null; }")).toEqual({ exports: ["default"], classDefault: false });
  expect(await scan("const Room = class {}; export default Room;")).toEqual({ exports: ["default"], classDefault: true });
  expect(await scan("export const Page = () => null;")).toEqual({ exports: ["Page"], classDefault: false });
});

it("will list modules imported or re-exported, not those imported later", async () => {
  const source = `import type { A } from "types";\nimport { b } from "value";\nexport { c } from "again";\nimport("later");\nexport default b as A;`;

  expect(await scanImports(source, "/index.ts")).toEqual(["value", "again"]);
});
