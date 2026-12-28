import { renderToString } from '@expressive/dom/server';
import { Component, type Context } from '@expressive/mvc';

import { checkSize, warn } from './check';
import { Document, Envelope, type Options } from './document';
import { lower } from './lower';
import { parse, serialize } from './markup';
import { reclass, sheetOf } from './sheet';
import { toText } from './text';

const DOCTYPE =
  '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">';
const END = '</body></html>';
const STATIC = { inline: true, markers: false };

interface Output {
  /** The whole document, doctype included. */
  html: string;
  /** What `html` reads as, for the plain-text part. */
  text: string;
}

/** The outermost first, so an inner `<Email>` overrides what it sets and keeps the rest. */
function merge(layers: Options[]) {
  const output: Options = {};

  // An Email in the page around leaves its place empty.
  layers.forEach(({ style, ...rest }) => {
    for (const [key, value] of Object.entries(rest))
      if (value !== undefined) Object.assign(output, { [key]: value });

    output.style = [output.style, style];
  });

  return output;
}

/**
 * Render any component to the HTML and plain-text parts of a message.
 *
 * An `<Email>` inside sets the document's options; without one it has the defaults.
 * Layout becomes tables: flex, simple grids, and boxes with padding, a background, a border or a size.
 * Styles are inlined, in terms email clients share; states and media queries go in a `<style>` in the head.
 * Rejects for an element or style with no equivalent in email, for a relative URL, for any error while rendering, and where there is nothing to send.
 */
export async function render(node: Component.Node): Promise<Output> {
  const { warnings, ...output } = await compose(node);
  const { process } = globalThis as {
    process?: { env?: Record<string, string> };
  };

  if (/^(?:development|test)$/.test(process?.env?.NODE_ENV || ''))
    warn(warnings);

  return output;
}

/** As `render`, with the context of a page. */
export async function compose(
  node: Component.Node,
  context?: Context
): Promise<Output & { warnings: string[] }> {
  const warnings: string[] = [];
  const envelope = new Envelope();
  const email = <Component for={envelope}>{node}</Component>;
  const { css, head, html } = await renderToString(
    context ? <Component for={context}>{email}</Component> : email,
    STATIC
  );

  if (!html.trim()) throw new Error('render() got nothing to send.');

  let page = html;
  let styles = css;

  if (!html.startsWith('<html')) {
    const around = await renderToString(
      <Document {...merge(envelope._layers)} />,
      STATIC
    );

    page = around.html.slice(0, -END.length) + html + END;
    styles += `\n${around.css}`;
  } else if (!html.includes('</head>'))
    throw new Error('render() needs a <head> in a document of your own.');

  const root = parse(page);
  const sheet = sheetOf(styles);

  lower(root, sheet.vars, sheet.plain, warnings);

  const rules = sheet.write();

  reclass(root, rules, sheet.names);

  const style = rules && `<style>${rules}</style>`;

  page = serialize(root).replace('</head>', () => `${head}${style}</head>`);

  checkSize(DOCTYPE + page, warnings);

  return { html: DOCTYPE + page, text: toText(page), warnings };
}
