import { expect, it, onTestFinished } from "vitest";

import { described } from "../../test.setup";

const ROUTE = { "api/(a).ts": "export const GET = () => 1;" };

it("will ask for TypeScript where there is none", async () => {
  await expect(described(ROUTE, "")).rejects.toThrow("The OpenAPI document is read from types, which needs TypeScript - npm install -D typescript.");
});

it("will refuse TypeScript 7.0, which has no API", async () => {
  const files = { ...ROUTE, "node_modules/typescript/package.json": `{ "main": "index.cjs" }`, "node_modules/typescript/index.cjs": `module.exports = { version: "7.0.2" };` };

  await expect(described(files, "")).rejects.toThrow("TypeScript 7.0.2 can't be read from - install 7.1 or later, or 5 or 6.");
});

it.each(["typescript", "typescript-7"])("will read under a tsconfig it extends, with the declarations it includes, with %s", { timeout: 30_000 }, async compiler => {
  const { document } = await described(
    {
      "base.json": `{ "compilerOptions": { "strict": false, "paths": { "~/*": ["./lib/*"] } } }`,
      "tsconfig.json": `{ "extends": "./base.json", "include": ["."] }`,
      "env.d.ts": "interface Env { region: string }",
      "lib/find.ts": "export const find = (): Env | null => null;",
      "api/(env).ts": `import { find } from "~/find"; export const GET = () => find();`,
    },
    compiler,
    null,
  );

  expect(document).toMatchObject({ components: { schemas: { Env: { properties: { region: { type: "string" } } } } } });
  expect(JSON.stringify(document)).toContain(`"null"`);
});

it.each(["typescript", "typescript-7"])("will read what a Model made by new() holds under any tsconfig, with %s", { timeout: 30_000 }, async compiler => {
  const files = { "api/(notes).ts": `import { Model } from "@expressive/mvc"; class Notes extends Model { list = ["Water"]; } const notes = Notes.new(); export const GET = () => notes.list;` };
  const { open } = await described(files, compiler, { strict: false });

  expect(open).toEqual([]);
});

it("will refuse TypeScript 7 under Bun", async () => {
  Object.defineProperty(process.versions, "bun", { value: "1.3.0", configurable: true });
  onTestFinished(() => void delete (process.versions as { bun?: string }).bun);

  await expect(described({ "api/(hi).ts": "export const GET = () => 1;" }, "typescript-7")).rejects.toThrow("can't be read from under Bun - run expressive with node");
});
