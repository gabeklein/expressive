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

  it("will pass over a _ style file - a partial - but not one in a _ folder", () => {
    expect(["_vars.scss", "(admin)/_p.css", "lib/_x.less", "_/_p.scss", "_/x.css"].map(file => privateOf(APP, join(APP, file)))).toEqual([undefined, undefined, undefined, { owner: APP, module: false }, { owner: APP, module: false }]);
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

    for (const file of ["app/(a)/_/helper.ts", "app/_.ts", "src/_x.ts", "src/h.ts"]) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), "");
    }

    symlinkSync(join(root, "src"), join(root, "app/(linked)"), "dir");
    symlinkSync(join(root, "src/h.ts"), join(root, "app/_h.ts"));
    symlinkSync(join(root, "app"), join(root, "app-link"), "dir");

    return root;
  }

  it("will read a file by its real path, private only inside the real app/", () => {
    const root = project();
    const app = canonical(join(root, "app"));

    expect([app.of(join(root, "app/_.ts")), app.of(join(root, "app/(a)/_/helper.ts"))]).toEqual([{ owner: join(root, "app"), module: true }, { owner: join(root, "app/(a)"), module: false }]);
    expect([app.of(join(root, "app/(linked)/_x.ts")), app.of(join(root, "app/_h.ts")), app.of(join(root, "src/_x.ts"))]).toEqual([undefined, undefined, undefined]);
    expect(app.logical(join(root, "app/_h.ts"))).toBe(join(root, "src/h.ts"));
    expect([app.of(join(root, "app/_missing.ts")), app.of("\0virtual"), app.of("bare")]).toEqual([{ owner: join(root, "app"), module: true }, undefined, undefined]);
  });

  it("will read app/ through a link to it, and a file in another case as its own where the filesystem ignores case", () => {
    const root = project();
    const upper = join(root, "APP/(a)/_/helper.ts");

    expect(canonical(join(root, "app-link")).of(join(root, "app/_.ts"))).toEqual({ owner: join(root, "app-link"), module: true });
    expect(canonical(join(root, "app")).of(upper)).toEqual(existsSync(upper) ? { owner: join(root, "app/(a)"), module: false } : undefined);
    expect(canonical(join(root, "nowhere")).of(join(root, "app/_.ts"))).toBeUndefined();
  });
});
