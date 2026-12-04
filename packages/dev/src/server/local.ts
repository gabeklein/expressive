import type { AppOptions } from "../settings";
import { layered } from "./env";
import { served } from "./files";

export { layered } from "./env";
export { staticFile } from "./files";

/** The node target's options for each request: `client`'s files, and `env` over `files` - only a plain object is the host's bindings. */
export function local(client: string, files: object, assetsDir = "assets"): (env?: unknown, ctx?: AppOptions["ctx"]) => AppOptions {
  const assets = served(client, `/${assetsDir}/`);
  const base = layered(files);

  return (env, ctx) => ({ env: plain(env) ? layered(files, env) : base, ctx, assets });
}

function plain(env: unknown): env is object {
  const proto = env && typeof env == "object" && Object.getPrototypeOf(env);

  return proto === Object.prototype || proto === null;
}
