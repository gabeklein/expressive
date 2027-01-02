import { existsSync } from "node:fs";
import { join, relative } from "node:path";

import type { Pages } from "../server/compose";
import type { Settings } from "../settings";
import type { ApiFile } from "./api";

export interface Project {
  root: string;
  appPath?: string;
  appDir?: string;
  configPath?: string;
}

export const GENERATED = ".expressive";

export function resolveProject(root: string): Project {
  const indexTs = join(root, "index.ts");

  return {
    root,
    ...appEntry(root),
    configPath: existsSync(indexTs) ? indexTs : undefined,
  };
}

function appEntry(root: string): Pick<Project, "appDir" | "appPath"> {
  const appDir = join(root, "app");
  const files = [join(root, "app.tsx"), join(root, "src", "app.tsx")].filter(file => existsSync(file));

  if (existsSync(appDir)) {
    if (files.length) throw new Error("Found both an app/ directory and app.tsx - pick routed mode or single-file.");
    return { appDir };
  }

  if (files.length > 1) throw new Error("Found both ./app.tsx and ./src/app.tsx - pick one.");

  if (!files.length) {
    if (existsSync(join(root, "index.html"))) throw new Error("Found index.html but no app for it - add app.tsx at project root or under src/ (or an app/ directory).");
    if (!existsSync(join(root, "api"))) throw new Error("Missing app.tsx at project root or under src/ (or an app/ directory), or an api/ directory to serve alone.");
  }

  return { appPath: files[0] };
}

/** Whether `project` has pages - without `app/` or `app.tsx` it is `api/` alone. */
export const hasPages = ({ appDir, appPath }: Project): boolean => !!(appDir ?? appPath);

/** The client's input where the project has pages, which starts the app. */
export const MAIN = `/${GENERATED}/main.tsx`;

export const PRERENDER_ENTRY = `/${GENERATED}/prerender.tsx`;
const SETTLE = 30_000;
export const UNMATCHED = "@expressive/dev#unmatched";

/** The client's entry, starting the app `platform`'s way - its generated routes, else the component at `app`. */
export const mainEntry = (platform: string, app?: string) =>
  app
    ? `import { start } from "${platform}/client";\nimport App from ${JSON.stringify(app)};\n\nstart(App);\n`
    : `import { start } from "${platform}/client";\nimport App, { preload } from "./routes.tsx";\n\nstart(App, preload);\n`;

export function prerenderEntry(platform: string, appImport: string, listed: string[], sources: string[] = [], routed = false): string {
  const imports = sources.map((source, index) => `import p${index} from ${JSON.stringify(source)};\n`).join("");
  const lists = sources.map((_, index) => `() => p${index}.paths()`).join(", ");

  return `\
import { render } from "${platform}/render";
import { Model } from "@expressive/mvc";
import { NotFound, Redirect, Router } from "${platform}";
import { jsx } from "${platform}/jsx-runtime";
import { scope } from "./call.ts";
import ${routed ? "* as routes" : "App"} from ${JSON.stringify(appImport)};
${imports}
export async function paths() {
  const found = ${JSON.stringify(listed)};

  for (const list of [${lists}]) {
    const mark = { called: false };

    try {
      found.push(...[await scope.run(mark, list)].flat());
    } catch (error) {
      if (!mark.called) throw error;
    }
  }

  return found;
}

const pages = new WeakMap();

Model.on({
  setup(self) {
    pages.set(self, scope.getStore());
  },
  catch(error, kind) {
    if (kind == "dead" || kind == "unused") return error;

    const mark = pages.get(this);

    if (mark && !mark.done) mark.failed ??= [error];
    else console.warn((mark ? mark.path : "A Model") + " failed after its page rendered at build: " + (error?.message ?? error));
  },
});

export default async function page(path) {
  let router;
  const stop = Router.on({ setup(self) { router = self; } });
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(new Error("did not settle within ${SETTLE / 1000}s.")), ${SETTLE});
  const mark = { called: false, abort, path };

  try {
${routed ? "    routes.used?.clear();\n" : ""}    const output = await scope.run(mark, () => render(jsx(${routed ? "routes.default" : "App"}, { path }), { signal: abort.signal }));
    if (mark.called) return null;
    if (mark.failed) throw mark.failed[0];
    return { output, path: router ? router.path : path, files: ${routed ? "[...(routes.used ?? [])]" : "[]"} };
  } catch (error) {
    if (mark.called) return null;
    if (error?.[Symbol.for("${UNMATCHED}")]) return "unmatched";
    if (error instanceof Redirect || error instanceof NotFound) return "decided";
    throw error;
  } finally {
    mark.done = true;
    clearTimeout(timer);
    stop();
  }
}
`;
}

/** The call module with no app/, rpc's own. */
export const PLAIN_CALL = `export { call, define, clientFor } from "@expressive/rpc";\n`;

/** A call module's \`clientFor\`: rpc's own, the client's class sending through the module's \`call\`. */
const CLIENT_FOR = `
export const clientFor = (Base, path, name) =>
  standin(Base, path, name, call);
`;

const NO_PAGE = `throw new Error(\`\${name}() is served at \${path}/\${name}, its params filled from the page that calls it - only a page has them; call it from one.\`);`;

/** The client's call module: rpc's \`call\`, each \`:name\` in a call's path filled from the page it's made from, as it is when called. */
export const caller = (platform: string) => `\
import { call as send, define, clientFor as standin } from "@expressive/rpc";

export { define };

const fill = (path, name) => {
  if (!path.includes("/:")) return path;
  if (typeof document == "undefined") ${NO_PAGE}

  const at = location.pathname;

  return import("${platform}").then(({ Router }) => Router[Symbol.for("@expressive/dev#call")](path, name, at));
};

export const call = async (path, name, ...args) => send(await fill(path, name), name, ...args);
${CLIENT_FOR}`;

/** A worker's call module: rpc's \`call\`, refusing a call with params - a worker has no page to fill them from. */
export const WORKER_CALL = `\
import { call as send, define, clientFor as standin } from "@expressive/rpc";

export { define };

export const call = async (path, name, ...args) => {
  if (path.includes("/:")) ${NO_PAGE}

  return send(path, name, ...args);
};
${CLIENT_FOR}`;

export const PRERENDER_CALL = `\
import { define, clientFor as standin } from "@expressive/rpc";

export { define };

const { AsyncLocalStorage } = process.getBuiltinModule("node:async_hooks");

export const scope = new AsyncLocalStorage();

function halt() {
  const error = new Error("Remote calls do not run at build.");
  const mark = scope.getStore();

  if (mark) {
    mark.called = true;
    if (mark.abort) queueMicrotask(() => mark.abort.abort(error));
  }

  return error;
}

export function call() {
  if (scope.getStore()?.abort) return halt(), new Promise(() => {});

  const refused = Promise.reject(halt());

  refused.catch(() => {});

  return refused;
}
${CLIENT_FOR}`;

/** The `api/` folder's modules for an entry, `routes` undefined without one. */
export interface ApiEntry {
  prefix: string;
  routes?: ApiFile[];
}

/** A plain module's names the client imports - its calls, error classes and remote classes - and nothing of it beyond them. */
const exposed = ({ calls, classes, remotes }: ApiFile) => [...new Set([...Object.keys({ ...calls }), ...Object.values({ ...classes }), ...Object.values({ ...remotes })])];

const served = ({ routes }: ApiEntry) => routes?.filter(route => route.kind !== "call" || exposed(route).length);

/** What the entry takes of a module: a call module's exposed names, a gate's default, a route's all. */
const taken = (route: ApiFile) => (route.kind === "call" ? exposed(route) : route.kind === "gate" ? ["default"] : undefined);

const apiImports = (from: string, api: ApiEntry, letter: string) =>
  (served(api) ?? []).map((route, i) => {
    const names = taken(route);
    const spec = JSON.stringify(importRel(from, route.file));

    return names ? `import { ${names.map((name, j) => `${name} as ${letter}${i}_${j}`).join(", ")} } from ${spec};` : `import * as ${letter}${i} from ${spec};`;
  });

const apiModule = (route: ApiFile, i: number, letter: string) => {
  const names = taken(route);

  return names ? `{ ${names.map((name, j) => `${JSON.stringify(name)}: ${letter}${i}_${j}`).join(", ")} }` : `${letter}${i}`;
};

const apiRef = ({ name, path, kind, calls, classes, remotes, rest }: ApiFile) => {
  const ids = Object.entries({ calls, classes, remotes })
    .filter(([, names]) => Object.keys({ ...names }).length)
    .map(([key, names]) => `, ${key}: ${JSON.stringify(names)}`)
    .join("");

  return `{ name: ${JSON.stringify(name)}, path: ${JSON.stringify(path)}, kind: ${JSON.stringify(kind)}${ids}${rest ? `, rest: ${JSON.stringify(rest)}` : ""} }`;
};

const apiArg = (api: ApiEntry, letter: string) => {
  const routes = served(api);

  return routes ? `{ prefix: ${JSON.stringify(api.prefix)}, routes: [${routes.map((route, i) => `{ ...${apiRef(route)}, module: ${apiModule(route, i, letter)} }`).join(", ")}] }` : "null";
};

const settingsImport = (project: Project, from: string) =>
  project.configPath ? `import settings from ${JSON.stringify(importRel(from, project.configPath))};` : `const settings = {};`;

/** The app below a host - settings, `api/` modules, pages and `app/`'s `_` modules - that `/fetch` and `/node` serve. */
export function appModule(platform: string, project: Project, from: string, api: ApiEntry, pages: Pages, modules?: ApiEntry): string {
  return [
    `import { compose } from "${platform}/server";`,
    settingsImport(project, from),
    ...apiImports(from, api, "a"),
    ...(modules ? apiImports(from, modules, "m") : []),
    "",
    `export default compose(settings, { api: ${apiArg(api, "a")}, pages: ${JSON.stringify(pages)}${modules ? `, modules: ${apiArg(modules, "m")}` : ""} });`,
    "",
  ].join("\n");
}

/** The node target's request options from `runtime`'s `local`: `dist/client`'s files, `env` over `.env` and `process.env`. */
export function localModule(platform: string, runtime: string, pages: Pages): string {
  return [
    `import { fileURLToPath } from "node:url";`,
    `import { env } from "${platform}";`,
    `import { local } from ${JSON.stringify(runtime)};`,
    "",
    `export default local(fileURLToPath(new URL("../client/", import.meta.url)), env, ${JSON.stringify(pages.assetsDir)});`,
    "",
  ].join("\n");
}

/** `@expressive/dev/fetch` in the server build - pages from `env.ASSETS` on the fetch target, `dist/client` on node. */
export function fetchModule(target: Settings["target"] = "node"): string {
  if (target === "fetch")
    return [
      `import app from "./app.ts";`,
      "",
      `const assets = env => (typeof env?.ASSETS?.fetch == "function" ? env.ASSETS : undefined);`,
      "",
      "export default { fetch: (request, env, ctx) => app(request, { env, ctx, assets: assets(env) }) };",
      "",
    ].join("\n");

  return [`import app from "./app.ts";`, `import options from "./local.ts";`, "", "export default { fetch: (request, env, ctx) => app(request, options(env, ctx)) };", ""].join("\n");
}

/** `@expressive/dev/node` in the server build: the app as a Node request listener, from `runtime`'s `listener`. */
export function nodeModule(runtime: string): string {
  return [`import { listener } from ${JSON.stringify(runtime)};`, `import app from "./app.ts";`, `import options from "./local.ts";`, "", "export default listener(app, options);", ""].join("\n");
}

const DOCUMENTS = Symbol.for("@expressive/dev#openapi");

/** Each dev server's OpenAPI document as JSON, by a key of its own - for its `/openapi` module, which runs beside it. */
export const documents = (): Map<string, () => Promise<string>> => ((globalThis as { [DOCUMENTS]?: Map<string, () => Promise<string>> })[DOCUMENTS] ??= new Map());

/** `@expressive/dev/openapi` on the server: the `document` a build wrote, else the dev server's as it is now. */
export const openapiModule = (server: string, document?: string | false): string =>
  document
    ? `const document = ${JSON.stringify(document)};\n\nexport default async () => JSON.parse(document);\n`
    : `export default async () => JSON.parse(await globalThis[Symbol.for(${JSON.stringify(DOCUMENTS.description)})].get(${JSON.stringify(server)})());\n`;

/** The server build's entry without a root `server.ts`: node listens on `PORT` or `port`, and finishes its requests when told to stop; fetch exports the app and `index.ts`'s named exports. */
export function serverEntry(platform: string, project: Project, from: string, named: string[], target: Settings["target"] = "node"): string {
  if (target === "fetch")
    return [`export { default } from "${platform}/fetch";`, ...(named.length ? [`export { ${named.join(", ")} } from ${JSON.stringify(importRel(from, project.configPath!))};`] : []), ""].join("\n");

  return [
    `import { createServer } from "node:http";`,
    `import handler from "${platform}/node";`,
    settingsImport(project, from),
    "",
    "const port = (process.env.PORT || settings.port) ?? 3000;",
    "const server = createServer(handler).listen(port, () => console.log(`Expressive running at http://localhost:${port}/`));",
    "",
    "const stop = () => {",
    "  server.close(() => process.exit());",
    "  setInterval(() => server.closeIdleConnections(), 50).unref();",
    "  setTimeout(() => process.exit(), 5000).unref();",
    "};",
    "",
    `process.once("SIGTERM", stop).once("SIGINT", stop);`,
    "",
  ].join("\n");
}

export function importRel(from: string, file: string): string {
  const rel = relative(from, file).replaceAll("\\", "/");
  return rel.startsWith(".") ? rel : "./" + rel;
}
