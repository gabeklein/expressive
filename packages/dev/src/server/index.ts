import { install } from "@expressive/rpc/protocol";

import type { App, Settings } from "../settings";
import { verifyGate, type ApiRoute, type Exports } from "./api";
import { compose as composed, type Pages } from "./compose";

export type { App, AppOptions } from "../settings";
export { Cookies, Current, type CookieOptions, type ExecutionCtx } from "@expressive/rpc";
export { HttpError, BadRequest, Unauthorized, PaymentRequired, Forbidden, NotFound, MethodNotAllowed, Conflict, Gone, PayloadTooLarge, UnprocessableEntity, TooManyRequests, InternalError, NotImplemented, ServiceUnavailable, Redirect } from "@expressive/rpc";
export { register as registerEnv } from "@expressive/env";

/** Entry plumbing: the `api/` folder's modules, or `app/`'s `_` modules, as the build imports them, and the prefix they serve under. */
interface ApiRefs {
  prefix: string;
  routes: (Omit<ApiRoute, "load"> & { module: Exports })[];
}

/** Entry plumbing: what the build passes `compose()` for `@expressive/dev/fetch` and `@expressive/dev/node`. */
interface Parts {
  api?: ApiRefs | null;
  pages?: Pages;
  // `app/`'s `_` modules.
  modules?: ApiRefs;
}

/**
 * The app from an entry's settings: `handle` around pages. For tests - no `api/` routes, and pages only through `assets`.
 *
 * `parts` is entry plumbing - the build passes it, and passing it installs rpc's request scope.
 *
 * @example
 * const app = compose(settings);
 * const page = await app(new Request("http://x/invite/abc"), { assets: { fetch: async () => new Response("<html></html>") } });
 */
export function compose(settings?: Settings, parts?: Parts): App {
  if (!parts) return composed(settings);

  install();

  return composed(settings, { api: refs(parts.api), pages: parts.pages, server: refs(parts.modules, gate) });
}

/** A `_` module's gate as loaded, refusing every call when its default is no function. */
function gate({ name, kind }: Omit<ApiRoute, "load">, module: Exports): Exports {
  if (kind === "gate") verifyGate(name, module);

  return module;
}

function refs(api?: ApiRefs | null, verify = (_: Omit<ApiRoute, "load">, module: Exports) => module) {
  if (!api) return;

  const routes = api.routes.map(({ module, ...ref }) => ({ ...ref, load: () => verify(ref, module) }));

  return { prefix: api.prefix, routes: () => routes };
}
