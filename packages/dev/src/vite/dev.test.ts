import { mkdtempSync, rmSync } from "node:fs";
import { createServer as listener, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ViteDevServer } from "vite";
import { expect, it, vi } from "vitest";

type Closing = { name: string; closeServer?(event: { reason: string }): void } | false;

const server = vi.hoisted(() => ({ listen: vi.fn(async () => {}), printUrls: vi.fn(), bindCLIShortcuts: vi.fn(), close: vi.fn(async () => {}), config: { cacheDir: "/app/.vite" } }));
const offerGuides = vi.hoisted(() => vi.fn(async (_root: string, _cacheDir: string) => {}));
const closing = vi.hoisted(() => ({ auto: true }));
const createServer = vi.hoisted(() =>
  vi.fn(async (config: { mode?: string; plugins: Closing[] }) => {
    if (closing.auto) for (const plugin of config.plugins) plugin && plugin.closeServer?.({ reason: "close" });

    return server;
  }),
);

vi.mock("vite", async importOriginal => ({ ...(await importOriginal<object>()), createServer }));
vi.mock("@expressive/inspect/vite", () => ({ default: () => ({ name: "inspect" }) }));
vi.mock("@expressive/env/vite", () => ({ env: () => ({ name: "env" }) }));

const registered = vi.hoisted(() => vi.fn());

vi.mock("@expressive/env", () => ({ register: registered }));
const command = vi.hoisted(() => vi.fn((_dotenv: boolean) => [{ name: "expressive", api: { config: async () => ({ port: 4000 }) } }, { name: "hot" }]));

vi.mock("./plugin", () => ({ command }));
vi.mock("./guides", () => ({ offerGuides }));

import { Web } from "@expressive/web/web";
import { runDev } from "./dev";

it("will listen on the configured port", async () => {
  await runDev("/app");

  expect(createServer).toHaveBeenCalledWith(expect.objectContaining({ root: "/app" }));
  expect(server.listen).toHaveBeenCalledWith(4000);
  expect(server.printUrls).toHaveBeenCalled();
  expect(server.bindCLIShortcuts).toHaveBeenCalledWith({ print: true });
});

it("will offer the guides for agents once it listens, before Vite reads the keyboard", async () => {
  let answer!: () => void;

  server.bindCLIShortcuts.mockClear();
  server.listen.mockClear();
  offerGuides.mockClear();
  offerGuides.mockImplementationOnce(() => new Promise(resolve => (answer = resolve)));

  const running = runDev("/app");

  await vi.waitFor(() => expect(offerGuides).toHaveBeenLastCalledWith("/app", "/app/.vite"));
  expect(server.listen).toHaveBeenCalledBefore(offerGuides);
  expect(server.bindCLIShortcuts).not.toHaveBeenCalled();

  answer();
  await running;
  expect(server.bindCLIShortcuts).toHaveBeenCalledOnce();
});

it("will listen on a given port over the configured one", async () => {
  await runDev("/app", { port: 5180 });

  expect(createServer).toHaveBeenLastCalledWith(expect.objectContaining({ server: { port: 5180 } }));
  expect(server.listen).toHaveBeenLastCalledWith(5180);
});

it("will keep the configured port when Vite restarts", { timeout: 30_000 }, async () => {
  const vite = await vi.importActual<typeof import("vite")>("vite");
  const root = mkdtempSync(join(tmpdir(), "expressive-dev-"));
  const free = await new Promise<number>(resolve => {
    const probe = listener().listen(0, () => {
      const { port } = probe.address() as AddressInfo;

      probe.close(() => resolve(port));
    });
  });
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  let running: ViteDevServer | undefined;

  command.mockReturnValueOnce([{ name: "expressive", api: { config: async () => ({ port: free }) } }]);
  createServer.mockImplementationOnce(async config => (running = await vite.createServer(config as object)) as never);

  const listening = () => (running?.httpServer?.address() as AddressInfo | null)?.port;
  const done = runDev(root);

  try {
    await vi.waitFor(() => expect(listening()).toBe(free), { timeout: 10_000 });
    await running!.restart();
    expect(listening()).toBe(free);
  } finally {
    await running?.close();
    log.mockRestore();
    rmSync(root, { recursive: true });
  }

  await done;
});

it("will serve the working directory by default", async () => {
  await runDev();

  expect(createServer).toHaveBeenLastCalledWith(expect.objectContaining({ root: process.cwd() }));
});

it("will always add the platform's plugins and env, and the inspect relay unless turned off", async () => {
  const names = () => createServer.mock.lastCall![0].plugins.map((plugin) => plugin && plugin.name);

  await runDev("/app");
  expect(names()).toEqual(["expressive", "hot", "env", "inspect", "expressive:closed"]);

  await runDev("/app", { inspect: false, env: false });
  expect(names()).toEqual(["expressive", "hot", "env", false, "expressive:closed"]);
});

it("will serve a given platform", async () => {
  const platform = Web.new();

  await runDev("/app", {}, platform);
  expect(command).toHaveBeenLastCalledWith(true, undefined, platform);
});

it("will register .env before the server starts", () => {
  expect(registered).toHaveBeenCalledBefore(createServer);
});

it("will not register .env for --no-env", async () => {
  registered.mockClear();

  await runDev("/app", { env: false });
  expect(registered).not.toHaveBeenCalled();
  expect(command).toHaveBeenLastCalledWith(false, undefined, undefined);
});

it("will take its mode from NODE_ENV", async () => {
  vi.stubEnv("NODE_ENV", "staging");
  await runDev("/app");
  expect(createServer.mock.lastCall![0].mode).toBe("staging");

  vi.stubEnv("NODE_ENV", "");
  await runDev("/app");
  expect(createServer.mock.lastCall![0].mode).toBeUndefined();

  vi.unstubAllEnvs();
});

it("will run until the server closes, through a restart, exiting 0 where a signal ends it", async () => {
  const done = vi.fn();
  const { exitCode } = process;

  process.exitCode = undefined;

  closing.auto = false;
  server.printUrls.mockClear();

  const running = runDev("/app").then(done);

  await vi.waitFor(() => expect(server.printUrls).toHaveBeenCalled());
  expect(process.exitCode).toBe(0);
  process.exitCode = exitCode;

  const plugin = createServer.mock.lastCall![0].plugins.at(-1) as Exclude<Closing, false>;

  plugin.closeServer!({ reason: "restart" });
  await new Promise(resolve => setTimeout(resolve));
  expect(done).not.toHaveBeenCalled();

  plugin.closeServer!({ reason: "close" });
  await running;
  closing.auto = true;
});

it("will close the server if it can't listen", async () => {
  server.listen.mockRejectedValueOnce(new Error("Port 4000 is already in use"));

  await expect(runDev("/app")).rejects.toThrow("Port 4000 is already in use");
  expect(server.close).toHaveBeenCalledOnce();
});
