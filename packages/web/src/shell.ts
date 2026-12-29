import type { Page } from "@expressive/dev/command";

import { LOADED, PRERENDERED, REPLACED } from "./marks";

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
const TAGS = /<!--[\s\S]*?-->|<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>|<title\b[\s\S]*?<\/title\s*>|<(?:meta|link)(?=[\s/>])(?:"[^"]*"|'[^']*'|[^"'>])*>/gi;
const DETAIL = /^(og:(?:image|video|audio)):.+/;
const ATTRIBUTE = /([^\s=>"'/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;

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

/** What a tag says about the page, by the rule `@expressive/dom` replaces head elements with. */
function keyOf(tag: string) {
  const [, name] = /^<(title|meta|link)\b/i.exec(tag) || [];

  if (!name || name.toLowerCase() == "title") return name && "title";

  const props: Record<string, string> = {};

  for (const [, key, ...values] of tag.matchAll(ATTRIBUTE)) props[key.toLowerCase()] ??= values.find(value => value !== undefined)!;

  if (name.toLowerCase() == "link") return props.rel?.toLowerCase() == "canonical" ? "canonical" : undefined;

  const about = props.name || props.property;

  return about && `meta ${about.toLowerCase().replace(DETAIL, "$1")}`;
}

/**
 * Put a rendered page into the shell: markup in `#root`, hoisted elements ahead of the head's `<title>`, rules last in the head.
 *
 * The shell's own tags for what the page says leave the head, listed on the root for `start` to fall back to.
 */
export function fill(shell: string, { path, files }: Page, { html, css, head }: Rendered): string {
  if (!ROOT.test(shell) || !shell.includes("</head>")) throw new Error(`Prerendering needs a <head> and an empty <div id="root"> in the shell.`);

  const attribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const mark = attribute(path);
  const load = files.length ? ` ${LOADED}="${attribute(JSON.stringify(files))}"` : "";
  const marked = head.replace(HEAD, `<$1 ${PRERENDERED}`);
  const style = css ? `<style ${PRERENDERED}>${css.replace(/<\/(style)/gi, "<\\/$1")}</style>\n` : "";
  const end = shell.indexOf("</head>");
  const said = new Set((head.match(TAGS) || []).map(keyOf));
  const replaced: string[] = [];
  let placed = false;

  const kept = shell.slice(0, end).replace(TAGS, tag => {
    const key = keyOf(tag);
    const own = key && said.has(key) ? "" : tag;

    if (!own) replaced.push(tag);
    if (key != "title" || placed) return own;

    placed = true;
    return marked + own;
  });
  const back = replaced.length ? ` ${REPLACED}="${attribute(replaced.join(""))}"` : "";
  const out = kept + (placed ? "" : marked) + style + shell.slice(end);

  return out.replace(ROOT, (_, open) => `${open} ${PRERENDERED}="${mark}"${load}${back}>${html}</div>`);
}
