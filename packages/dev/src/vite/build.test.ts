import { expect, it, vi } from "vitest";
import type { PluginOption } from "vite";

const build = vi.hoisted(() => vi.fn(async () => {}));

const prerender = vi.hoisted(() => vi.fn(async function* (): AsyncGenerator<object> {}));
const write = vi.hoisted(() =>
  vi.fn(async (_dir: string, pages: () => AsyncIterable<object>) => {
    for await (const _ of pages());
  }),
);

vi.mock("vite", async importOriginal => ({ ...(await importOriginal<object>()), build }));
vi.mock("./prerender", () => ({ prerender }));
vi.mock("../web/prerender", () => ({ prerender: write }));
vi.mock("./project", async importOriginal => ({ ...(await importOriginal<object>()), resolveProject: (root: string) => ({ root, appPath: root == "/api" ? undefined : "/app/app.tsx" }) }));
vi.mock("./plugin", async importOriginal => {
  const { command, ...rest } = await importOriginal<typeof import("./plugin")>();
  return { ...rest, command: vi.fn(command) };
});

const registered = vi.hoisted(() => vi.fn());

vi.mock("@expressive/env", () => ({ register: registered }));

import { prerenderBuild } from "./render";
import { buildApp, clientBuild, runBuild, serverBuild } from "./build";
import { command } from "./plugin";
import { Platform, type Built, type Page } from "../platform";
import { Browser } from "../web";

it("will build the client, the server, then prerender", async () => {
  await runBuild("/app", { pretty: true });

  expect(build.mock.calls.map(([config]: any) => config.build.outDir)).toEqual(["dist/client", "dist/server"]);
  expect(build.mock.calls[0]).toMatchObject([{ root: "/app", build: { minify: false } }]);
  expect(write).toHaveBeenCalledWith("/app/dist/client", expect.any(Function));
  expect(prerender).toHaveBeenCalledWith("/app", { pretty: true }, [], expect.any(Browser));

  const [, , kept] = prerender.mock.calls[0] as unknown[];

  expect(vi.mocked(command).mock.calls.map(([, given]) => given === kept)).toEqual([true, true]);
});

it("will register .env before building", async () => {
  expect(registered).toHaveBeenCalledBefore(build);
});

it("will not register .env for --no-env", async () => {
  registered.mockClear();

  await runBuild("/app", { env: false, write: false });
  expect(registered).not.toHaveBeenCalled();
});

it("will not prerender when opted out, building in memory or without pages", async () => {
  write.mockClear();

  await runBuild("/app", { html: false });
  await runBuild("/app", { write: false });
  await runBuild("/api");

  expect(write).not.toHaveBeenCalled();
});

it("will bundle the prerender entry as one module", () => {
  expect(prerenderBuild("/app", "/app/dist/.prerender")).toMatchObject({
    root: "/app",
    build: { outDir: "/app/dist/.prerender", rollupOptions: { input: "/.expressive/prerender.tsx", output: { entryFileNames: "prerender.js", codeSplitting: false } } },
  });
  expect((prerenderBuild("/app", "/out").build!.rollupOptions!.output as any).assetFileNames).toBeUndefined();
  expect(prerenderBuild("/app", "/out", { pretty: true }).build!.rollupOptions!.output).toMatchObject({ assetFileNames: "[name].[ext]" });
});

it("will build for a given platform, handing it the pages once both are built", async () => {
  class Native extends Platform {
    name = "@acme/native";
    read: Page[] = [];
    built = vi.fn(async ({ pages }: Built) => {
      for await (const page of pages()) this.read.push(page);
    });
    plugins = (): PluginOption[] => [{ name: "both" }, [Promise.resolve({ name: "build", apply: "build" as const })], false];
  }

  const native = Native.new();

  const page = { path: "/", files: [], output: {} };

  prerender.mockClear();
  prerender.mockImplementationOnce(async function* () {
    yield page;
  });
  build.mockClear();
  await buildApp("/app", {}, native);

  expect(native.read).toEqual([page]);

  expect(native.built).toHaveBeenCalledAfter(build);
  expect(prerender).toHaveBeenCalledWith("/app", {}, [], native);

  const [, both, [later], none] = (build.mock.lastCall as any)[0].plugins;

  expect([both, await later, none]).toEqual([{ name: "both" }, { name: "build", apply: "build" }, false]);

  native.built.mockRejectedValueOnce(new Error("no simulator"));
  await expect(buildApp("/app", {}, native)).rejects.toThrow("no simulator");
  await buildApp("/app", { write: false }, native);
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
    expect(names(config)).toEqual(["expressive", "expressive:html", "expressive:env"]);
    expect(config.plugins!.some(plugin => plugin instanceof Promise)).toBe(true);
  }

  expect(names(serverBuild("/app", { env: false }))).toEqual(["expressive", "expressive:html", "expressive:env"]);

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
