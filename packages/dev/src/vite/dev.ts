import { register } from "@expressive/env";
import { env } from "@expressive/env/vite";
import inspect from "@expressive/inspect/vite";
import { createServer } from "vite";

import { nodeMode, pickup, viteConfigFile } from "./config";
import { offerGuides } from "./guides";
import type { Platform } from "../platform";
import { survive } from "../server/survive";
import { command } from "./plugin";

export interface DevOptions {
  /** Serve inspect's `/__inspect` relay - default `true`. */
  inspect?: boolean;
  /** Port to listen on - over `index.ts`'s `port` and Vite's. */
  port?: number;
  /** Copy `.env` files into `process.env`, keys not already set - default `true`. `env` reads them either way. */
  env?: boolean;
}

/** `expressive dev` - a Vite dev server with the host plugin and, unless turned off, inspect's relay. Resolves once the server closes, not as it restarts. */
export async function runDev(root = process.cwd(), { inspect: relay = true, port, env: dotenv = true }: DevOptions = {}, platform?: Platform): Promise<void> {
  const [host, ...added] = command(dotenv, undefined, platform);
  let close!: () => void;
  const closed = new Promise<void>(resolve => (close = resolve));
  const listening = { port };

  if (dotenv) register();

  const server = await createServer({
    root,
    mode: nodeMode(),
    configFile: viteConfigFile(root),
    plugins: [host, ...added, env(), relay && inspect(), ...(await pickup(root)), { name: "expressive:closed", closeServer: ({ reason }) => void (reason === "close" && close()) }],
    server: listening,
  });

  survive();

  const configured = (await host.api!.config()).port;

  // A restart resolves these options again and listens on the port they give.
  listening.port ??= configured;

  try {
    await server.listen(listening.port);
  } catch (error) {
    await server.close();
    throw error;
  }
  server.printUrls();
  process.exitCode ??= 0;
  await offerGuides(root, server.config.cacheDir);
  server.bindCLIShortcuts({ print: true });
  await closed;
}
