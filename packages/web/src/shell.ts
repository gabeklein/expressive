import type { Page } from "@expressive/dev/command";

import { LOADED, PRERENDERED } from "./marks";

/** The client's input where the project has pages, as `Platform.plugins` documents - it starts the app. */
export const MAIN = "/.expressive/main.tsx";

const SHELL = `\
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>App</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="${MAIN}"></script>
  </body>
</html>
`;

const ROOT = /(<div\b[^>]*(?<![-\w])id=["']root["'][^>]*)>\s*<\/div>/;
const HEAD = /<(title|meta|link)\b/g;

/** What `@expressive/dom/server` renders a page to. */
export interface Rendered {
  html: string;
  css: string;
  head: string;
}

/** The document an app opens in: a project's `index.html` with the root and script it needs, or this one. */
export function indexHtml(source = SHELL): string {
  let out = source;

  if (!/id=["']root["']/.test(out)) out = injectBeforeBody(out, `<div id="root"></div>`);
  if (!out.includes(MAIN.slice(1)))
    out = injectBeforeBody(out, `<script type="module" src="${MAIN}"></script>`);

  return out;
}

function injectBeforeBody(html: string, tag: string): string {
  return html.includes("</body>")
    ? html.replace("</body>", `  ${tag}\n  </body>`)
    : html + "\n" + tag + "\n";
}

/** Put a rendered page into the shell: markup in `#root`, hoisted elements ahead of the head's `<title>`, rules last in the head. */
export function fill(shell: string, { path, files }: Page, { html, css, head }: Rendered): string {
  if (!ROOT.test(shell) || !shell.includes("</head>")) throw new Error(`Prerendering needs a <head> and an empty <div id="root"> in the shell.`);

  const attribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const mark = attribute(path);
  const load = files.length ? ` ${LOADED}="${attribute(JSON.stringify(files))}"` : "";
  const marked = head.replace(HEAD, `<$1 ${PRERENDERED}`);
  const style = css ? `<style ${PRERENDERED}>${css.replace(/<\/(style)/gi, "<\\/$1")}</style>\n` : "";
  const end = shell.indexOf("</head>");
  const title = shell.slice(0, end).replace(/<!--[\s\S]*?-->/g, match => " ".repeat(match.length)).search(/<title\b/);
  const spot = title >= 0 ? title : end;
  const out = shell.slice(0, spot) + marked + shell.slice(spot, end) + style + shell.slice(end);

  return out.replace(ROOT, (_, open) => `${open} ${PRERENDERED}="${mark}"${load}>${html}</div>`);
}
