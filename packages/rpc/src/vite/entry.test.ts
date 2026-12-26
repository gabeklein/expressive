import { afterEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { packageOf } from "./entry";

const dirs: string[] = [];

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function installed(name: string, exports?: unknown) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "rpc-entry-")));
  const dir = join(root, "node_modules", name);

  dirs.push(root);
  mkdirSync(join(root, "api/admin"), { recursive: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name, exports }));

  return { root, dir, importer: join(root, "api/admin/notes.ts") };
}

describe("packageOf", () => {
  it("will find the remote entry of a package's root or subpath, as a file", () => {
    const { dir, importer } = installed("@scope/store", { ".": { remote: "./remote.js", default: "./server.js" }, "./sub": { remote: { import: "./sub.remote.mjs", default: "./sub.remote.cjs" } }, "./old": { remote: { default: "./old.js" } } });
    const file = join(dir, "package.json");

    expect(packageOf("@scope/store", importer)).toEqual({ name: "@scope/store", file, target: "./remote.js", remote: join(dir, "remote.js") });
    expect(packageOf("@scope/store/sub", importer)).toEqual({ name: "@scope/store", file, target: "./sub.remote.mjs", remote: join(dir, "sub.remote.mjs") });
    expect(packageOf("@scope/store/old", importer)).toEqual({ name: "@scope/store", file, target: "./old.js", remote: join(dir, "old.js") });
    expect(packageOf("@scope/store/none", importer)).toEqual({ name: "@scope/store", file });
  });

  it("will read exports that are the root's conditions themselves", () => {
    const { dir, importer } = installed("store", { remote: "./remote.js", default: "./server.js" });

    expect(packageOf("store", importer)).toMatchObject({ remote: join(dir, "remote.js") });
    expect(packageOf("store/sub", importer)).toEqual({ name: "store", file: join(dir, "package.json") });
  });

  it("will not take a package without the condition", () => {
    for (const exports of [undefined, "./index.js", { ".": "./index.js" }, { ".": { default: "./index.js" } }, { ".": { remote: null } }, { ".": { remote: { require: "./remote.cjs" } } }, { ".": { import: { remote: "./remote.js" } } }, { "./*": { remote: "./*.remote.js" } }]) {
      const { dir, importer } = installed("store", exports);

      expect(packageOf("store", importer)).toEqual({ name: "store", file: join(dir, "package.json") });
    }
  });

  it("will give no file for a target that leaves the package", () => {
    for (const target of ["../secret.js", "./lib/../../secret.js", "/etc/secret.js", "remote.js", "./.."]) {
      const { dir, importer } = installed("store", { remote: target });

      expect(packageOf("store", importer)).toEqual({ name: "store", file: join(dir, "package.json"), target });
    }
  });

  it("will take a package.json it cannot read as one without the condition", () => {
    for (const source of ["{ not json", "null", "5", `"store"`]) {
      const { dir, importer } = installed("store", { remote: "./remote.js" });

      mkdirSync(join(dir, "dist"));
      writeFileSync(join(dir, "dist/package.json"), source);

      expect(packageOf("store", importer, join(dir, "dist/index.js"))).toMatchObject({ remote: join(dir, "remote.js") });

      writeFileSync(join(dir, "package.json"), source);
      utimesSync(join(dir, "package.json"), new Date(), new Date(Date.now() + 5000));

      expect(packageOf("store", importer)).toEqual({ name: "store", file: join(dir, "package.json") });
      expect(packageOf("store", importer, join(dir, "dist/index.js"))).toBeUndefined();
    }
  });

  it("will give the entry where a linked package really is, and none for a package not installed", () => {
    const { root, dir, importer } = installed("real", { ".": { remote: "./remote.js" } });

    symlinkSync(dir, join(root, "node_modules/linked"));

    expect(packageOf("linked", importer)).toEqual({ name: "linked", file: join(dir, "package.json"), target: "./remote.js", remote: join(dir, "remote.js") });
    expect(packageOf("missing", importer)).toBeUndefined();
    expect(packageOf("", importer)).toBeUndefined();
  });

  it("will find a resolved file's package by its name alone", () => {
    const { dir, importer } = installed("store", { remote: "./remote.js" });

    mkdirSync(join(dir, "dist"));
    writeFileSync(join(dir, "dist/package.json"), `{ "type": "module" }`);

    expect(packageOf("store", importer, join(dir, "dist/index.js"))).toMatchObject({ remote: join(dir, "remote.js") });
    expect(packageOf("other", importer, join(dir, "dist/index.js"))).toBeUndefined();
  });

  it("will read a package.json again once it changes", () => {
    const { dir, importer } = installed("store", "./index.js");

    expect(packageOf("store", importer)).not.toHaveProperty("remote");
    expect(packageOf("store", importer)).not.toHaveProperty("remote");

    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "store", exports: { remote: "./remote.js" } }));
    utimesSync(join(dir, "package.json"), new Date(), new Date(Date.now() + 5000));

    expect(packageOf("store", importer)).toMatchObject({ remote: join(dir, "remote.js") });
  });
});
