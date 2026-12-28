import { expect, it, vi } from "vitest";
import type { PluginOption } from "vite";

const build = vi.hoisted(() => vi.fn(async () => {}));

const prerender = vi.hoisted(() => vi.fn(async () => []));

vi.mock("vite", async importOriginal => ({ ...(await importOriginal<object>()), build }));
vi.mock("./prerender", () => ({ prerender }));
vi.mock("./plugin", async importOriginal => {
  const { command, ...rest } = await importOriginal<typeof import("./plugin")>();
  return { ...rest, command: vi.fn(command) };
});

const registered = vi.hoisted(() => vi.fn());

vi.mock("@expressive/env", () => ({ register: registered }));

import { prerenderBuild } from "./render";
import { buildApp, clientBuild, runBuild, serverBuild } from "./build";
import { command } from "./plugin";
import { Platform } from "../platform";
import { Browser } from "../web";

it("will build the client, the server, then prerender", async () => {
  await runBuild("/app", { pretty: true });

  expect(build.mock.calls.map(([config]: any) => config.build.outDir)).toEqual(["dist/client", "dist/server"]);
  expect(build.mock.calls[0]).toMatchObject([{ root: "/app", build: { minify: false } }]);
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

it("will not prerender when opted out or building in memory", async () => {
  prerender.mockClear();

  await runBuild("/app", { html: false });
  await runBuild("/app", { write: false });

  expect(prerender).not.toHaveBeenCalled();
});

it("will warn and keep the client build if prerendering fails", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

  prerender.mockRejectedValueOnce(new Error("window is not defined"));

  await expect(runBuild("/app")).resolves.toBeUndefined();
  expect(warn).toHaveBeenCalledWith("Prerendering failed - every page renders in the browser: window is not defined");

  warn.mockRestore();
});

it("will bundle the prerender entry as one module", () => {
  expect(prerenderBuild("/app", "/app/dist/.prerender")).toMatchObject({
    root: "/app",
    build: { outDir: "/app/dist/.prerender", rollupOptions: { input: "/.expressive/prerender.tsx", output: { entryFileNames: "prerender.js", codeSplitting: false } } },
  });
  expect((prerenderBuild("/app", "/out").build!.rollupOptions!.output as any).assetFileNames).toBeUndefined();
  expect(prerenderBuild("/app", "/out", { pretty: true }).build!.rollupOptions!.output).toMatchObject({ assetFileNames: "[name].[ext]" });
});

it("will build for a given platform, prerendering as it asks once both are built", async () => {
  class Native extends Platform {
    name = "@acme/native";
    built = vi.fn((prerender: () => Promise<void>) => prerender());
    plugins = (): PluginOption[] => [{ name: "both" }, [Promise.resolve({ name: "build", apply: "build" as const })], false];
  }

  const native = Native.new();

  prerender.mockClear();
  build.mockClear();
  await buildApp("/app", {}, native);

  expect(native.built).toHaveBeenCalledAfter(build);
  expect(prerender).toHaveBeenCalledWith("/app", {}, [], native);

  const [, both, [later], none] = (build.mock.lastCall as any)[0].plugins;

  expect([both, await later, none]).toEqual([{ name: "both", apply: "serve" }, { name: "build", apply: "build" }, false]);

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
    expect(names(config)).toEqual(["expressive", "expressive:env"]);
    expect(config.plugins!.some(plugin => plugin instanceof Promise)).toBe(true);
  }

  expect(names(serverBuild("/app", { env: false }))).toEqual(["expressive", "expressive:env"]);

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
