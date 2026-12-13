import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import type { Sources } from "@expressive/rpc/vite";

import { canonical, privateOf, reaches, scanServer, verifyServer } from "./private";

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
    expect(["_/audit.ts", "_/sub/index.ts", "_report/lib.ts", "_notes.md", "(admin)/_/x/y.ts", "_types.d.ts", "_x.test.ts"].map(file => privateOf(APP, join(APP, file))?.module)).toEqual([false, false, false, false, false, false, false]);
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

describe("canonical", () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  });

  function project() {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "private-")));
    dirs.push(root);

    for (const file of ["app/(a)/_/helper.ts", "shared/admin/_.ts", "shared/admin/_x/data.txt", "api/x.ts"]) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), "");
    }

    symlinkSync(join(root, "shared/admin"), join(root, "app/(admin)"), "dir");
    symlinkSync(join(root, "app"), join(root, "app/(a)/loop"), "dir");
    symlinkSync(join(root, "missing"), join(root, "app/dead"), "dir");

    return root;
  }

  it("will map a file reached through a linked folder back into app/", () => {
    const root = project();
    const app = canonical(join(root, "app"));

    expect(app.logical(join(root, "shared/admin/_.ts"))).toBe(join(root, "app/(admin)/_.ts"));
    expect([app.of(join(root, "shared/admin/_.ts")), app.of(join(root, "shared/admin/_x/data.txt"))]).toEqual([
      { owner: join(root, "app/(admin)"), module: true },
      { owner: join(root, "app/(admin)"), module: false },
    ]);
    expect([app.of(join(root, "app/(a)/loop/(a)/_/helper.ts")), app.of(join(root, "api/x.ts")), app.of("\0virtual"), app.of(join(root, "node_modules/x/_y.ts"))]).toEqual([{ owner: join(root, "app/(a)"), module: false }, undefined, undefined, undefined]);
  });

  it("will read a file in another case as its own where the filesystem ignores case", () => {
    const root = project();
    const app = canonical(join(root, "app"));
    const upper = join(root, "APP/(a)/_/helper.ts");

    expect(app.of(upper)).toEqual(existsSync(upper) ? { owner: join(root, "app/(a)"), module: false } : undefined);
  });

  it("will find links again after a reset", () => {
    const root = project();
    const app = canonical(join(root, "app"));

    expect(app.of(join(root, "elsewhere/_.ts"))).toBeUndefined();

    mkdirSync(join(root, "elsewhere"));
    writeFileSync(join(root, "elsewhere/_.ts"), "");
    symlinkSync(join(root, "elsewhere"), join(root, "app/(late)"), "dir");

    expect(app.of(join(root, "elsewhere/_.ts"))).toBeUndefined();
    app.reset();
    expect(app.of(join(root, "elsewhere/_.ts"))).toEqual({ owner: join(root, "app/(late)"), module: true });
  });
});
