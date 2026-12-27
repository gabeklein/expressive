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
  htmlPath?: string;
}

export const GENERATED = ".expressive";

export const SHELL = `\
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/${GENERATED}/main.tsx"></script>
  </body>
</html>
`;

export function resolveProject(root: string): Project {
  const indexTs = join(root, "index.ts");
  const indexHtml = join(root, "index.html");

  return {
    root,
    ...appEntry(root),
    configPath: existsSync(indexTs) ? indexTs : undefined,
    htmlPath: existsSync(indexHtml) ? indexHtml : undefined,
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

export const PRERENDERED = "data-prerender";
export const LOADED = "data-prerender-load";

export const UNMATCHED = "@expressive/dev#unmatched";

export const PRERENDER_ENTRY = `/${GENERATED}/prerender.tsx`;

const SETTLE = 30_000;

export function bootstrap(appImport: string, routed = false): string {
  return `\
import { hydrate, render } from "@expressive/dom";
import { jsx } from "@expressive/dev/jsx-runtime";
import ${routed ? "* as routes" : "App"} from ${JSON.stringify(appImport)};

const el = document.getElementById("root");
if (!el) throw new Error("Missing #root element");

const adopt = el.getAttribute("${PRERENDERED}") === location.pathname.replace(/(.)\\/$/, "$1");
${routed ? `let files = [];
try { files = JSON.parse(el.getAttribute("${LOADED}") ?? "[]"); } catch {}

el.removeAttribute("${LOADED}");

` : ""}for (const node of document.querySelectorAll("[${PRERENDERED}]"))
  if (adopt || node === el) node.removeAttribute("${PRERENDERED}");
  else node.remove();

const start = () => (adopt ? hydrate : render)(jsx(${routed ? "routes.default" : "App"}, {}), el);

${routed ? "if (adopt && routes.preload) routes.preload(files).then(start);\nelse start();" : "start();"}
`;
}

export function prerenderEntry(appImport: string, listed: string[], sources: string[] = [], routed = false): string {
  const imports = sources.map((source, index) => `import p${index} from ${JSON.stringify(source)};\n`).join("");
  const lists = sources.map((_, index) => `() => p${index}.paths()`).join(", ");

  return `\
import { renderToString } from "@expressive/dom/server";
import { Model } from "@expressive/mvc";
import { NotFound, Redirect, Router } from "@expressive/dev";
import { jsx } from "@expressive/dev/jsx-runtime";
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
${routed ? "    routes.used?.clear();\n" : ""}    const output = await scope.run(mark, () => renderToString(jsx(${routed ? "routes.default" : "App"}, { path }), { signal: abort.signal }));
    if (mark.called) return null;
    if (mark.failed) throw mark.failed[0];
    return { ...output, path: router ? router.path : path${routed ? ", files: [...(routes.used ?? [])]" : ""} };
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
export const PLAIN_CALL = `export { call, define } from "@expressive/rpc";\n`;

const NO_PAGE = `throw new Error(\`\${name}() is served at \${path}/\${name}, its params filled from the page that calls it - only a page has them; call it from one.\`);`;

/** The client's call module: rpc's \`call\`, each \`:name\` in a call's path filled from the page it's made from, as it is when called. */
export const CALLER = `\
import { call as send, define } from "@expressive/rpc";

export { define };

const fill = (path, name) => {
  if (!path.includes("/:")) return path;
  if (typeof document == "undefined") ${NO_PAGE}

  const at = location.pathname;

  return import("@expressive/dev").then(({ Route }) => Route[Symbol.for("@expressive/dev#call")](path, name, at));
};

export const call = async (path, name, ...args) => send(await fill(path, name), name, ...args);
`;

/** A worker's call module: rpc's \`call\`, refusing a call with params - a worker has no page to fill them from. */
export const WORKER_CALL = `\
import { call as send, define } from "@expressive/rpc";

export { define };

export const call = async (path, name, ...args) => {
  if (path.includes("/:")) ${NO_PAGE}

  return send(path, name, ...args);
};
`;

export const PRERENDER_CALL = `\
import { define } from "@expressive/rpc";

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
`;

export function ensureBootstrap(html: string): string {
  let out = html;

  if (!/id=["']root["']/.test(out)) out = injectBeforeBody(out, `<div id="root"></div>`);
  if (!out.includes(`${GENERATED}/main.tsx`))
    out = injectBeforeBody(out, `<script type="module" src="/${GENERATED}/main.tsx"></script>`);

  return out;
}

function injectBeforeBody(html: string, tag: string): string {
  return html.includes("</body>")
    ? html.replace("</body>", `  ${tag}\n  </body>`)
    : html + "\n" + tag + "\n";
}

/** The `api/` folder's modules for an entry, `routes` undefined without one. */
export interface ApiEntry {
  prefix: string;
  routes?: ApiFile[];
}

/** A plain module's names the client imports - its calls and error classes - and nothing of it beyond them. */
const exposed = ({ calls, classes }: ApiFile) => [...new Set([...Object.keys({ ...calls }), ...Object.values({ ...classes })])];

const served = ({ routes }: ApiEntry) => routes?.filter(route => route.kind !== "call" || exposed(route).length);

/** What the entry takes of a module: a call module's exposed names, a `_` gate's default, an `api/` gate's or route's all. */
const taken = (route: ApiFile, server: boolean) => (route.kind === "call" ? exposed(route) : server ? ["default"] : undefined);

const apiImports = (from: string, api: ApiEntry, letter: string, server: boolean) =>
  (served(api) ?? []).map((route, i) => {
    const names = taken(route, server);
    const spec = JSON.stringify(importRel(from, route.file));

    return names ? `import { ${names.map((name, j) => `${name} as ${letter}${i}_${j}`).join(", ")} } from ${spec};` : `import * as ${letter}${i} from ${spec};`;
  });

const apiModule = (route: ApiFile, i: number, letter: string, server: boolean) => {
  const names = taken(route, server);

  return names ? `{ ${names.map((name, j) => `${JSON.stringify(name)}: ${letter}${i}_${j}`).join(", ")} }` : `${letter}${i}`;
};

const apiRef = ({ name, path, kind, calls, classes, rest }: ApiFile) => {
  const ids = Object.keys({ ...calls, ...classes }).length ? `, calls: ${JSON.stringify(calls)}, classes: ${JSON.stringify(classes)}` : "";

  return `{ name: ${JSON.stringify(name)}, path: ${JSON.stringify(path)}, kind: ${JSON.stringify(kind)}${ids}${rest ? `, rest: ${JSON.stringify(rest)}` : ""} }`;
};

const apiArg = (api: ApiEntry, letter: string, server: boolean) => {
  const routes = served(api);

  return routes ? `{ prefix: ${JSON.stringify(api.prefix)}, routes: [${routes.map((route, i) => `{ ...${apiRef(route)}, module: ${apiModule(route, i, letter, server)} }`).join(", ")}] }` : "null";
};

const settingsImport = (project: Project, from: string) =>
  project.configPath ? `import settings from ${JSON.stringify(importRel(from, project.configPath))};` : `const settings = {};`;

/** The app below a host - settings, `api/` modules, pages and `app/`'s `_` modules - that `/fetch` and `/node` serve. */
export function appModule(project: Project, from: string, api: ApiEntry, pages: Pages, modules?: ApiEntry): string {
  return [
    `import { compose } from "@expressive/dev/server";`,
    settingsImport(project, from),
    ...apiImports(from, api, "a", false),
    ...(modules ? apiImports(from, modules, "m", true) : []),
    "",
    `export default compose(settings, { api: ${apiArg(api, "a", false)}, pages: ${JSON.stringify(pages)}${modules ? `, modules: ${apiArg(modules, "m", true)}` : ""} });`,
    "",
  ].join("\n");
}

/** The node target's request options from `runtime`'s `local`: `dist/client`'s files, `env` over `.env` and `process.env`. */
export function localModule(runtime: string, pages: Pages): string {
  return [
    `import { fileURLToPath } from "node:url";`,
    `import { env } from "@expressive/dev";`,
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

/** The server build's entry without a root `server.ts`: node listens on `port`; fetch exports the app and `index.ts`'s named exports. */
export function serverEntry(project: Project, from: string, named: string[], target: Settings["target"] = "node"): string {
  if (target === "fetch")
    return [`export { default } from "@expressive/dev/fetch";`, ...(named.length ? [`export { ${named.join(", ")} } from ${JSON.stringify(importRel(from, project.configPath!))};`] : []), ""].join("\n");

  return [
    `import { createServer } from "node:http";`,
    `import handler from "@expressive/dev/node";`,
    settingsImport(project, from),
    "",
    "const port = settings.port ?? 3000;",
    "",
    "createServer(handler).listen(port, () => console.log(`Expressive running at http://localhost:${port}/`));",
    "",
  ].join("\n");
}

export function importRel(from: string, file: string): string {
  const rel = relative(from, file).replaceAll("\\", "/");
  return rel.startsWith(".") ? rel : "./" + rel;
}
