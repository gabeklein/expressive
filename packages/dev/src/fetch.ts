import type { Env, ExecutionCtx } from "@expressive/rpc";
import { install } from "@expressive/rpc/protocol";

import type { AppOptions, Settings } from "./settings";
import type { ApiRoute } from "./server/api";
import { compose as app, type Pages } from "./server/compose";
import { layered } from "./server/env";
import { served } from "./server/files";

/** The `api/` folder's modules as the entry imports them, and the prefix they serve under. */
export interface ApiRefs {
  prefix: string;
  routes: Omit<ApiRoute, "load">[];
}

/**
 * Entry plumbing, not app API: `@expressive/dev/app` as the build generates it.
 *
 * Without `local` (the fetch target), the app's `assets` default to `env.ASSETS`, and `env` is the host's as is.
 * With it (the node target), `assets` are `local.client`'s files, and `env` layers the host's over `local.env` - `@expressive/env`'s view of `process.env` and the `.env` files. Only a plain object is the host's bindings - another (Bun's `Server`) is ignored.
 * `api/` modules come in `apiModules`, described by `apiRefs` in the same order - a ref's `calls` and `classes` name the exports a client may call and the error classes it may get; `null` without an `api/` folder.
 */
export function compose(settings: Settings, apiModules: Record<string, unknown>[] = [], apiRefs: ApiRefs | null = null, pages?: Pages, local?: { client: string; env: object }): { fetch(request: Request, env?: Env, ctx?: Partial<ExecutionCtx>): Promise<Response> } {
  install();

  const routes = apiRefs?.routes.map((ref, i) => ({ ...ref, load: () => apiModules[i] }));
  const api = routes && { prefix: apiRefs!.prefix, routes: () => routes };
  const inner = app(settings, { api, pages });
  const files = local && served(local.client, `/${pages?.assetsDir ?? "assets"}/`);
  const base = local && layered(local.env);

  return {
    fetch: (request, env, ctx) =>
      local ? inner(request, { env: plain(env) ? layered(local.env, env) : base, ctx, assets: files }) : inner(request, { env, ctx, assets: bound(env) }),
  };
}

const plain = (env: unknown): env is object => {
  const proto = env && typeof env == "object" && Object.getPrototypeOf(env);

  return proto === Object.prototype || proto === null;
};

function bound(env: object = {}): AppOptions["assets"] {
  const { ASSETS } = env as { ASSETS?: AppOptions["assets"] };

  if (typeof ASSETS?.fetch == "function") return ASSETS;
}
