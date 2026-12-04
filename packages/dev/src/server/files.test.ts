import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { fileResponse, served, staticFile } from "./files";

describe("static files", () => {
  const dir = mkdtempSync(join(tmpdir(), "client-"));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "index.html"), "<html></html>");
  writeFileSync(join(dir, "assets", "app.js"), "1");

  it("sends a file under the directory with its type, opened on first read", async () => {
    writeFileSync(join(dir, "late.txt"), "1");

    const res = fileResponse(dir, "/late.txt")!;
    await new Promise(done => setTimeout(done, 20));
    unlinkSync(join(dir, "late.txt"));

    expect(res.headers.get("content-type")).toContain("text/plain");
    await expect(res.text()).rejects.toThrow();
  });

  it("will cancel a file's body whether or not it was read", async () => {
    await fileResponse(dir, "/index.html")!.body!.cancel();

    const reader = fileResponse(dir, "/index.html")!.body!.getReader();
    await reader.read();
    await reader.cancel();
  });

  it("will not serve a missing file, a directory, or a path outside the directory", () => {
    expect(fileResponse(dir, "/nope.js")).toBeUndefined();
    expect(fileResponse(dir, "/assets")).toBeUndefined();
    expect(fileResponse(dir, "/../" + dir.split("/").pop() + "/index.html")).toBeUndefined();
    expect(fileResponse(join(dir, "assets"), "/../index.html")).toBeUndefined();
    expect(fileResponse(dir, "/%E0%A4%A")).toBeUndefined();
  });

  it("will serve a folder's index.html for its path", async () => {
    mkdirSync(join(dir, "map"));
    writeFileSync(join(dir, "map", "index.html"), "map");

    expect(await staticFile(dir, "/map/")!.text()).toBe("map");
    expect(await staticFile(dir, "/map")!.text()).toBe("map");
    expect(staticFile(dir, "/nope")).toBeUndefined();
  });
});

describe("served", () => {
  it("will serve a file, typed by extension, caching only the immutable folder", async () => {
    const dir = mkdtempSync(join(tmpdir(), "client-"));
    mkdirSync(join(dir, "assets"));
    writeFileSync(join(dir, "data.bin"), "1");
    writeFileSync(join(dir, "assets", "app.js"), "1");

    const assets = served(dir, "/assets/");
    const bin = await assets.fetch(new Request("http://x/data.bin"));
    const missing = await assets.fetch(new Request("http://x/assets/gone.js"));

    expect([bin.headers.get("content-type"), bin.headers.has("cache-control")]).toEqual(["application/octet-stream", false]);
    expect((await assets.fetch(new Request("http://x/assets/app.js"))).headers.get("cache-control")).toContain("immutable");
    expect([missing.status, await missing.text(), missing.headers.has("cache-control")]).toEqual([404, "Not found", false]);
  });
});
