import type { IncomingMessage, ServerResponse } from "node:http";

const UNBUILT = "@expressive/dev/node is the built server app - `expressive dev build` makes it for server.ts. Dev serves the app itself and never runs server.ts.";

/**
 * The built server app as a Node request listener, for `server.ts`.
 *
 * Covers `handle`, then `api/` calls and routes, then pages and files from `dist/client` - `env` layers over `process.env` and the `.env` files.
 * Answers every request, so as Express middleware nothing after it runs. A request it cannot read gets 400.
 * Node target only: a client import or a fetch-target build fails, any import fails `expressive dev`, and elsewhere - a unit test - it throws.
 *
 * @example
 * createServer(handler).listen(3000);
 */
const handler = (_req: IncomingMessage, _res: ServerResponse): void => {
  throw new Error(UNBUILT);
};

export default handler;
