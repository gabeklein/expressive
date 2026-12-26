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
  it("will find the rpc-runtime of a package's root or subpath, as a specifier and a file", () => {
    const { dir, importer } = installed("@scope/store", { ".": "./server.js", "./rpc-runtime": "./remote.js", "./sub/rpc-runtime": { browser: "./sub.browser.js", import: "./sub.mjs", default: "./sub.cjs" }, "./old/rpc-runtime": { import: "./old.mjs", default: "./old.cjs" }, "./older/rpc-runtime": { default: "./older.js" }, "./first/rpc-runtime": { import: "./a.js", browser: "./b.js" }, "./built/rpc-runtime": { types: "./a.d.ts", import: { types: "./a.d.ts", default: "./built.js" } }, "./list/rpc-runtime": [{ require: "./list.cjs" }, "./list.js"] });
    const file = join(dir, "package.json");

    expect(packageOf("@scope/store", importer)).toEqual({ name: "@scope/store", file, spec: "@scope/store/rpc-runtime", target: "./remote.js", remote: join(dir, "remote.js") });
    expect(packageOf("@scope/store/sub", importer)).toEqual({ name: "@scope/store", file, spec: "@scope/store/sub/rpc-runtime", target: "./sub.browser.js", remote: join(dir, "sub.browser.js") });
    expect(packageOf("@scope/store/old", importer)).toMatchObject({ target: "./old.mjs" });
    expect(packageOf("@scope/store/older", importer)).toMatchObject({ target: "./older.js" });
    expect(packageOf("@scope/store/first", importer)).toMatchObject({ target: "./a.js" });
    expect(packageOf("@scope/store/built", importer)).toMatchObject({ target: "./built.js" });
    expect(packageOf("@scope/store/list", importer)).toMatchObject({ target: "./list.js" });
    expect(packageOf("@scope/store/none", importer)).toEqual({ name: "@scope/store", file, spec: "@scope/store/none/rpc-runtime" });
  });

  it("will not take a package without the path", () => {
    for (const exports of [undefined, "./index.js", { ".": "./index.js" }, { remote: "./remote.js", default: "./index.js" }, { ".": { remote: "./remote.js" } }, { "./rpc-runtime": null }, { "./*": "./*.js" }]) {
      const { dir, importer } = installed("store", exports);

      expect(packageOf("store", importer)).toEqual({ name: "store", file: join(dir, "package.json"), spec: "store/rpc-runtime" });
    }
  });

  it("will give no file for a path naming nothing a client can load", () => {
    for (const entry of [{ require: "./remote.cjs" }, { types: "./remote.d.ts" }, [], 5]) {
      const { importer } = installed("store", { "./rpc-runtime": entry });
      const found = packageOf("store", importer);

      expect(found).toMatchObject({ target: JSON.stringify(entry) });
      expect(found).not.toHaveProperty("remote");
    }
  });

  it("will give no file for a target that leaves the package", () => {
    for (const target of ["../secret.js", "./lib/../../secret.js", "/etc/secret.js", "remote.js", "./.."]) {
      const { importer } = installed("store", { "./rpc-runtime": target });
      const found = packageOf("store", importer);

      expect(found).toMatchObject({ target });
      expect(found).not.toHaveProperty("remote");
    }
  });

  it("will take a package.json it cannot read as one without the path", () => {
    for (const source of ["{ not json", "null", "5", `"store"`]) {
      const { dir, importer } = installed("store", { "./rpc-runtime": "./remote.js" });

      mkdirSync(join(dir, "dist"));
      writeFileSync(join(dir, "dist/package.json"), source);

      expect(packageOf("store", importer, join(dir, "dist/index.js"))).toMatchObject({ remote: join(dir, "remote.js") });

      writeFileSync(join(dir, "package.json"), source);
      utimesSync(join(dir, "package.json"), new Date(), new Date(Date.now() + 5000));

      expect(packageOf("store", importer)).toEqual({ name: "store", file: join(dir, "package.json"), spec: "store/rpc-runtime" });
      expect(packageOf("store", importer, join(dir, "dist/index.js"))).toBeUndefined();
    }
  });

  it("will give the file where a linked package really is, and none for a package not installed", () => {
    const { root, dir, importer } = installed("real", { "./rpc-runtime": "./remote.js" });

    symlinkSync(dir, join(root, "node_modules/linked"));

    expect(packageOf("linked", importer)).toEqual({ name: "linked", file: join(dir, "package.json"), spec: "linked/rpc-runtime", target: "./remote.js", remote: join(dir, "remote.js") });
    expect(packageOf("missing", importer)).toBeUndefined();
    expect(packageOf("", importer)).toBeUndefined();
  });

  it("will find a resolved file's package by its name alone", () => {
    const { dir, importer } = installed("store", { "./rpc-runtime": "./remote.js" });

    mkdirSync(join(dir, "dist"));
    writeFileSync(join(dir, "dist/package.json"), `{ "type": "module" }`);

    expect(packageOf("store", importer, join(dir, "dist/index.js"))).toMatchObject({ remote: join(dir, "remote.js") });
    expect(packageOf("other", importer, join(dir, "dist/index.js"))).toBeUndefined();
  });

  it("will read a package.json again once it changes", () => {
    const { dir, importer } = installed("store", "./index.js");

    expect(packageOf("store", importer)).not.toHaveProperty("remote");
    expect(packageOf("store", importer)).not.toHaveProperty("remote");

    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "store", exports: { "./rpc-runtime": "./remote.js" } }));
    utimesSync(join(dir, "package.json"), new Date(), new Date(Date.now() + 5000));

    expect(packageOf("store", importer)).toMatchObject({ remote: join(dir, "remote.js") });
  });
});
