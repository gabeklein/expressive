import { GENERATED, UNMATCHED } from "../vite/project";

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

export const PRERENDERED = "data-prerender";
export const LOADED = "data-prerender-load";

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
