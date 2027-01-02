import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import type { PluginOption } from "vite";

const build = vi.hoisted(() => vi.fn(async (): Promise<object> => ({ output: [] })));

const prerender = vi.hoisted(() => vi.fn(async function* (): AsyncGenerator<object> {}));

vi.mock("vite", async importOriginal => ({ ...(await importOriginal<object>()), build }));
const close = vi.hoisted(() => vi.fn());
const launch = vi.hoisted(() => vi.fn(async (..._: unknown[]) => ({ document: async () => "around", close })));

vi.mock("./prerender", () => ({ prerender }));
vi.mock("./render", () => ({ launch }));
vi.mock("./project", async importOriginal => ({ ...(await importOriginal<object>()), resolveProject: (root: string) => ({ root, appPath: root == "/api" ? undefined : "/app/app.tsx" }) }));
vi.mock("./plugin", async importOriginal => {
  const { command, ...rest } = await importOriginal<typeof import("./plugin")>();
  return { ...rest, command: vi.fn(command) };
});

const registered = vi.hoisted(() => vi.fn());

vi.mock("@expressive/env", () => ({ register: registered }));

import { build as finish, clientBuild, runBuild, serverBuild } from "./build";
import { command } from "./plugin";
import { fixture } from "../../test.setup";
import { Platform, type Built, type Page } from "../platform";

const { prerenderBuild } = await vi.importActual<typeof import("./render")>("./render");

class Native extends Platform {
  name = "@acme/native";
  built = vi.fn(async ({ document, pages }: Built) => {
    expect(await document()).toBe("around");
    for await (const _ of pages());
  });
}

it("will build the client, the server, then the platform's pages", async () => {
  const native = Native.new();

  await runBuild("/app", { pretty: true }, native);

  expect(build.mock.calls.map(([config]: any) => config.build.outDir)).toEqual(["dist/client", "dist/server"]);
  expect(build.mock.calls[0]).toMatchObject([{ root: "/app", build: { minify: false } }]);
  expect(native.built).toHaveBeenCalledWith({ dir: "/app/dist/client", document: expect.any(Function), pages: expect.any(Function) });
  expect(launch).toHaveBeenCalledExactlyOnceWith("/app", { pretty: true }, [], native);
  expect(prerender).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();

  const [, , kept] = launch.mock.calls[0];

  expect(vi.mocked(command).mock.calls.map(([, given]) => given === kept)).toEqual([true, true]);
});

it("will resolve whether both builds are done, not watching", async () => {
  const watcher = { close() {} };

  expect(await finish("/app", {}, Native.new())).toBe(true);
  expect(await finish("/api", {})).toBe(true);

  build.mockResolvedValueOnce(watcher);
  expect(await finish("/api", {})).toBe(false);
  build.mockResolvedValueOnce({ output: [] }).mockResolvedValueOnce(watcher);
  expect(await finish("/api", {})).toBe(false);
});

it("will register .env before building", async () => {
  expect(registered).toHaveBeenCalledBefore(build);
});

it("will not register .env for --no-env", async () => {
  registered.mockClear();

  await runBuild("/app", { env: false, write: false });
  expect(registered).not.toHaveBeenCalled();
});

it("will not read pages in memory, without any, or for a platform with nothing to finish", async () => {
  const native = Native.new();

  prerender.mockClear();

  await runBuild("/app", { write: false }, native);
  await runBuild("/api", {}, native);
  await runBuild("/app", {}, Native.new({ built: undefined }));

  expect(native.built).not.toHaveBeenCalled();
  expect(prerender).not.toHaveBeenCalled();
});

it("will bundle the prerender entry as one module", () => {
  expect(prerenderBuild("/app", "/app/dist/.prerender")).toMatchObject({
    root: "/app",
    build: { outDir: "/app/dist/.prerender", rollupOptions: { input: "/.expressive/prerender.tsx", output: { entryFileNames: "prerender.mjs", codeSplitting: false } } },
  });
  expect((prerenderBuild("/app", "/out").build!.rollupOptions!.output as any).assetFileNames).toBeUndefined();
  expect(prerenderBuild("/app", "/out", { pretty: true }).build!.rollupOptions!.output).toMatchObject({ assetFileNames: "[name].[ext]" });
});

it("will build for a given platform, handing it the pages once both are built", async () => {
  class Mine extends Native {
    read: Page[] = [];
    built = vi.fn(async ({ pages }: Built) => {
      for await (const page of pages()) this.read.push(page);
    });
    plugins = (): PluginOption[] => [{ name: "both" }, [Promise.resolve({ name: "build", apply: "build" as const })], false];
  }

  const native = Mine.new();

  const page = { path: "/", files: [], output: {} };

  prerender.mockClear();
  prerender.mockImplementationOnce(async function* () {
    yield page;
  });
  build.mockClear();
  await runBuild("/app", {}, native);

  expect(native.read).toEqual([page]);

  expect(native.built).toHaveBeenCalledAfter(build);

  const [, , both, [later], none] = (build.mock.lastCall as any)[0].plugins;

  expect([both, await later, none]).toEqual([{ name: "both" }, { name: "build", apply: "build" }, false]);

  native.built.mockRejectedValueOnce(new Error("no simulator"));
  await expect(runBuild("/app", {}, native)).rejects.toThrow("no simulator");
  await runBuild("/app", { write: false }, native);
  expect(native.built).toHaveBeenCalledTimes(2);
});

it("will build the working directory by default", async () => {
  build.mockClear();

  await runBuild();

  expect(build).toHaveBeenCalledWith(expect.objectContaining({ root: process.cwd() }));
});

it("will always add env, and take mode from NODE_ENV", () => {
  const names = (config: { plugins?: unknown[] }) => config.plugins!.filter(plugin => !(plugin instanceof Promise)).map((plugin: any) => plugin && plugin.name);

  for (const config of [clientBuild("/app"), serverBuild("/app"), prerenderBuild("/app", "/out")]) {
    expect(names(config)).toEqual(["expressive", "expressive:compiled", "@expressive/dom:hot", "expressive:server-hot", "expressive:env"]);
    expect(config.plugins!.some(plugin => plugin instanceof Promise)).toBe(true);
  }

  expect(names(serverBuild("/app", { env: false }))).toEqual(["expressive", "expressive:compiled", "@expressive/dom:hot", "expressive:server-hot", "expressive:env"]);

  vi.stubEnv("NODE_ENV", "staging");
  expect(clientBuild("/app").mode).toBe("staging");
  vi.stubEnv("NODE_ENV", "");
  expect(clientBuild("/app").mode).toBeUndefined();
  vi.unstubAllEnvs();
});

it("will minify and write by default", () => {
  expect(clientBuild("/app").build).toMatchObject({ minify: true, write: true });
  expect(serverBuild("/app").build).toMatchObject({ write: true });
});

it("will leave public/ to the client build", () => {
  expect(clientBuild("/app").build?.copyPublicDir).toBeUndefined();
  expect(serverBuild("/app").build).toMatchObject({ copyPublicDir: false });
});

it("will give a platform the error of a bundle that doesn't build", async () => {
  launch.mockRejectedValueOnce(new Error("no bundle"));
  await expect(runBuild("/app", {}, Native.new())).rejects.toThrow("no bundle");
});

it("will write an OpenAPI document of a project's routes", async () => {
  onTestFinished(() => void vi.restoreAllMocks());

  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const root = fixture({ "api/(hi).ts": "export const GET = () => 'hi' as string;" });
  const file = join(root, "dist/openapi.json");

  await runBuild(root, { spec: false });
  await runBuild(root, { write: false });
  expect(existsSync(file)).toBe(false);

  await runBuild(root);
  expect(Object.keys(JSON.parse(readFileSync(file, "utf8")).paths)).toEqual(["/api/hi"]);
  expect(log).toHaveBeenLastCalledWith("Wrote dist/openapi.json.");

  writeFileSync(join(root, "api/(hi).ts"), "export const GET = () => 1 as any;");
  await runBuild(root);
  expect(log).toHaveBeenLastCalledWith("Wrote dist/openapi.json. It leaves 1 open - expressive dev build spec lists them.");
  expect(warn).not.toHaveBeenCalled();
});

it("will build without a document where none can be made, leaving no old one", async () => {
  onTestFinished(() => void vi.restoreAllMocks());

  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const old = (root: string) => {
    mkdirSync(join(root, "dist"));
    writeFileSync(join(root, "dist/openapi.json"), "{}");

    return root;
  };

  const plain = old(fixture({}));

  await runBuild(plain);
  expect(existsSync(join(plain, "dist/openapi.json"))).toBe(false);
  expect(warn).not.toHaveBeenCalled();

  const untyped = old(fixture({ "api/(hi).ts": "export const GET = () => 1;" }, ""));

  await runBuild(untyped);
  expect(existsSync(join(untyped, "dist/openapi.json"))).toBe(false);
  expect(warn).toHaveBeenCalledExactlyOnceWith("No dist/openapi.json, and --no-spec skips it: The OpenAPI document is read from types, which needs TypeScript - npm install -D typescript.");
  expect(log).not.toHaveBeenCalled();
});
