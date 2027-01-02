const UNSERVED = "@expressive/dev/openapi is the app's own document - its dev server and its build have it, a test doesn't.";

/**
 * The OpenAPI 3.1 document of the app's `api/` routes, for a route to serve.
 *
 * In dev it follows each edit. A build writes it into the server bundle. Each call gives a copy, free to change.
 * It lists every route but those marked `@internal`, so gate the route serving it where that matters.
 * Needs `typescript` in the project, in dev and at build. A client import fails, and so does a call elsewhere - a unit test.
 *
 * @example
 * const GET = async () => ({ ...(await spec()), servers: [{ url: "https://api.example.com" }] });
 */
async function spec(): Promise<Record<string, unknown>> {
  throw new Error(UNSERVED);
}

export default spec;
