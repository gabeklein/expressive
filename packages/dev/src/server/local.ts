import type { IncomingMessage, ServerResponse } from "node:http";
import { toNode } from "@expressive/rpc/http";

import type { App, AppOptions } from "../settings";
import { layered } from "./env";
import { served } from "./files";
import { survive } from "./survive";

export { layered } from "./env";
export { staticFile } from "./files";

type Options = (env?: unknown, ctx?: AppOptions["ctx"]) => AppOptions;

/** The node target's options for each request: `client`'s files, and `env` over `files` - only a plain object is the host's bindings. */
export function local(client: string, files: object, assetsDir = "assets"): Options {
  const assets = served(client, `/${assetsDir}/`);
  const base = layered(files);

  return (env, ctx) => ({ env: plain(env) ? layered(files, env) : base, ctx, assets });
}

/** `app` as a Node request listener with the node target's options - it answers every request, an unreadable one with 400. */
export function listener(app: App, options: Options): (req: IncomingMessage, res: ServerResponse) => void {
  const node = toNode(request => app(request, options()));

  survive();

  return (req, res) => node(req, res);
}

function plain(env: unknown): env is object {
  const proto = env && typeof env == "object" && Object.getPrototypeOf(env);

  return proto === Object.prototype || proto === null;
}
