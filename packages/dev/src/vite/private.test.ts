import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { Sources } from "@expressive/rpc/vite";

import { privateOf, reaches, scanServer, verifyServer } from "./private";

const APP = "/x/app";

describe("privateOf", () => {
  it("will read a _ module's owner folder, and a helper's", () => {
    expect(["_.ts", "_/index.ts", "_report.ts", "_report/index.tsx", "(admin)/_/index.ts", "(admin)/_report.ts"].map(file => privateOf(APP, join(APP, file)))).toEqual([
      { owner: APP, module: true },
      { owner: APP, module: true },
      { owner: APP, module: true },
      { owner: APP, module: true },
      { owner: join(APP, "(admin)"), module: true },
      { owner: join(APP, "(admin)"), module: true },
    ]);
    expect(["_/audit.ts", "_/sub/index.ts", "_report/lib.ts", "_notes.md", "(admin)/_/x/y.ts"].map(file => privateOf(APP, join(APP, file))?.module)).toEqual([false, false, false, false, false]);
  });

  it("will find nothing outside app/'s _ entries", () => {
    expect([APP, "/x/api/_x.ts", "/elsewhere/_x.ts", join(APP, "(a)/b.ts"), join(APP, "__mocks__/a.ts")].map(file => privateOf(APP, file))).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it("will let a folder and below reach what it keeps", () => {
    expect([reaches(APP, join(APP, "a.ts")), reaches(join(APP, "(a)"), join(APP, "(a)/(b)/c.tsx")), reaches(join(APP, "(a)"), join(APP, "(ab)/c.tsx")), reaches(APP, "/x/api/a.ts")]).toEqual([true, true, false, false]);
  });
});

const SOURCES: Sources = {
  resolve: async (spec, importer) => [".ts", ""].map(ext => join(dirname(importer), spec + ext)).find(file => existsSync(file)),
  read: file => readFileSync(file, "utf8"),
};

describe("scanServer", () => {
  it("will take async exports as calls, leaving the default gate and verbs to nothing special", async () => {
    const scan = await scanServer("/x/app/_.ts", "export default () => {}; export async function save(id: string) {} export async function GET() {} export const helper = () => {}; export class Taken extends Error {}", SOURCES, () => false);

    expect([scan.calls, scan.signatures, scan.errors, scan.problems]).toEqual([["save", "GET"], { save: ["id"], GET: [] }, [{ name: "Taken" }], []]);
  });

  it("will refuse a class gate", async () => {
    expect((await scanServer("/x/app/_.ts", "export default class Gate {}", SOURCES, () => false)).problems).toEqual(["a `_` module's default is its gate - a function, not a class: export default () => { Session.new() }"]);
  });
});

describe("verifyServer", () => {
  it("will throw on a default that is no function", () => {
    expect(() => verifyServer("app/_.ts", { default: 1 })).toThrow("app/_.ts: `default` is not a function - a `_` module's default is its gate");
    expect(() => verifyServer("app/_.ts", { default: () => {}, save: async () => {} })).not.toThrow();
    expect(() => verifyServer("app/_.ts", {})).not.toThrow();
  });
});
