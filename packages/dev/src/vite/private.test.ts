import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import type { Sources } from "@expressive/rpc/vite";

import { canonical, privateOf, reaches, scanServer } from "./private";

const APP = "/x/app";

describe("privateOf", () => {
  it("will read a _ module's owner folder, and take any other _ file as server code but no module", () => {
    expect(["_index.ts", "_report.ts", "_report.tsx", "(admin)/_index.ts", "(admin)/_report.ts", "_m.mjs", "_t.mts"].map(file => privateOf(APP, join(APP, file)))).toEqual([
      ...Array(3).fill({ owner: APP, module: true }),
      ...Array(2).fill({ owner: join(APP, "(admin)"), module: true }),
      ...Array(2).fill({ owner: APP, module: true }),
    ]);
    expect(["_notes.md", "_types.d.ts", "_x.test.ts", "_c.cjs", "_/x.ts", "(admin)/_x/y.ts"].map(file => privateOf(APP, join(APP, file)))).toEqual([
      ...Array(5).fill({ owner: APP, module: false }),
      { owner: join(APP, "(admin)"), module: false },
    ]);
  });

  it("will pass over a _ style file - a partial", () => {
    expect(["_vars.scss", "(admin)/_p.css", "lib/_x.less"].map(file => privateOf(APP, join(APP, file)))).toEqual([undefined, undefined, undefined]);
  });

  it("will pass over a plugin's _ page file, but never a script", () => {
    const types = new Set([".mdx", ".mjs"]);

    expect(["_note.mdx", "_note.mjs", "_x/note.mdx"].map(file => privateOf(APP, join(APP, file), types)?.owner)).toEqual([undefined, APP, APP]);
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
    const scan = await scanServer("/x/app/_index.ts", "export default () => {}; export async function save(id: string) {} export async function GET() {} export const helper = () => {}; export class Taken extends Error {}", SOURCES, () => false);

    expect([scan.calls, scan.signatures, scan.errors, scan.problems]).toEqual([["save", "GET"], { save: ["id"], GET: [] }, [{ name: "Taken" }], []]);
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

    for (const file of ["app/(a)/_report.ts", "app/_index.ts", "src/_x.ts", "src/h.ts"]) {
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

    expect([app.of(join(root, "app/_index.ts")), app.of(join(root, "app/(a)/_report.ts"))]).toEqual([{ owner: join(root, "app"), module: true }, { owner: join(root, "app/(a)"), module: true }]);
    expect([app.of(join(root, "app/(linked)/_x.ts")), app.of(join(root, "app/_h.ts")), app.of(join(root, "src/_x.ts"))]).toEqual([undefined, undefined, undefined]);
    expect(app.logical(join(root, "app/_h.ts"))).toBe(join(root, "src/h.ts"));
    expect([app.of(join(root, "app/_missing.ts")), app.of("\0virtual"), app.of("bare")]).toEqual([{ owner: join(root, "app"), module: true }, undefined, undefined]);
  });

  it("will read app/ through a link to it, and a file in another case as its own where the filesystem ignores case", () => {
    const root = project();
    const upper = join(root, "APP/(a)/_report.ts");

    expect(canonical(join(root, "app-link")).of(join(root, "app/_index.ts"))).toEqual({ owner: join(root, "app-link"), module: true });
    expect(canonical(join(root, "app")).of(upper)).toEqual(existsSync(upper) ? { owner: join(root, "app/(a)"), module: true } : undefined);
    expect(canonical(join(root, "nowhere")).of(join(root, "app/_index.ts"))).toBeUndefined();
  });
});
