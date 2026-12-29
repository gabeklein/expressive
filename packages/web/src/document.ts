import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { scripts } from "./scripts";
import { fill, type Rendered } from "./shell";

/** In what a layout made from the path of the page, here none. */
const NOWHERE = /expressivenowhere/i;
const ELEMENT = /<(script|style|title|noscript|template)(?=[\s>])(?:"[^"]*"|[^">])*>[^]*?<\/\1\s*>|<(?:base|link|meta)(?=[\s>])(?:"[^"]*"|[^">])*>/g;
const ATTRIBUTE = / ([^\s=]+)="([^"]*)"/g;
const WRITES = /<html[\s>]/;

export interface Outlined {
  /** The shell with what the root route says of the document. */
  shell: string;
  /** Whether the root route wrote an `<html>`. */
  written: boolean;
  /** Of what a page's `<head>` holds besides title, meta and link elements, what `shell` is without. */
  own(head: string): string;
  /** Why it could not be rendered. */
  error?: Error;
}

type Place = Parameters<typeof scripts>[2];

/** The file whose component surrounds an app's pages. */
export function entryOf(root: string): string {
  const app = join(root, "app");

  if (existsSync(app)) return join(app, readdirSync(app).find(name => /^index\.[jt]sx?$/.test(name)) ?? "index.tsx");

  return [join(root, "app.tsx"), join(root, "src/app.tsx")].find(existsSync)!;
}

const whole = (head: string) => head;

/** Put what surrounds every page into `shell`, warning where the root route writes an `<html>` that isn't there. */
export async function outlined(shell: string, root: string, document: () => Promise<unknown>, place: Place, warn: (message: string) => void): Promise<Outlined> {
  const entry = entryOf(root);
  const name = relative(root, entry);
  const writes = () => existsSync(entry) && WRITES.test(readFileSync(entry, "utf8"));
  let found: Rendered | undefined;

  try {
    found = (await document()) as Rendered | undefined;
  } catch (error) {
    if (writes()) warn(`The <html> of ${name} did not render in Node, so the document is without it until scripts load: ${(error as Error).message}`);

    return { shell, written: false, own: whole, error: error as Error };
  }

  if (found?.shell) {
    const made = (found.shell.head.match(ELEMENT) || []).map(element => NOWHERE.test(element));

    return {
      shell: around(shell, { ...found, shell: await placed({ ...found.shell, head: unmade(found.shell.head) }, entry, place) }),
      written: true,
      own: head => (head.match(ELEMENT) || []).filter((_, i) => made[i]).join(""),
    };
  }

  if (writes()) warn(`The <html> of ${name} surrounds only some pages, so the document is without it until scripts load. ${LAYOUT}`);

  return { shell, written: false, own: whole };
}

export const LAYOUT = "Return it from the `Layout` of a Route in app/index.tsx.";

/** A document's scripts, each where `place` puts it. */
export async function placed(shell: NonNullable<Rendered["shell"]>, entry: string, place: Place) {
  return { ...shell, head: await scripts(shell.head, dirname(entry), place) };
}

/** The shell around no page: its tags stay for good, so without the marks of a page's. */
function around(shell: string, document: Rendered) {
  const { html, body, head } = document.shell!;

  return fill(shell, { path: "/", files: [] }, { ...document, html: "", head: unmade(document.head), shell: { html: attributes(html), body: attributes(body), head } })
    .replace(/ data-prerender(-\w+)?="[^"]*"/g, "")
    .replace(/(<(?:title|meta|link)) data-prerender/g, "$1");
}

const unmade = (head: string) => head.replace(ELEMENT, element => (NOWHERE.test(element) ? "" : element));

const attributes = (all: string) => all.replace(ATTRIBUTE, (own, name, value: string) => {
  if (!NOWHERE.test(value)) return own;

  const rest = name == "class" && value.split(/\s+/).filter(word => !NOWHERE.test(word)).join(" ");

  return rest ? ` class="${rest}"` : "";
});
