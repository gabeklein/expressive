import { renderToString } from '@expressive/dom/server';
import type { Component } from '@expressive/mvc';

import { lower } from './lower';
import { parse, serialize } from './markup';
import { reclass, sheetOf } from './sheet';
import { toText } from './text';

const DOCTYPE =
  '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">';

interface Output {
  /** The whole document, doctype included. */
  html: string;
  /** What `html` reads as, for the plain-text part. */
  text: string;
}

/**
 * Render an `<Email>` to the HTML and plain-text parts of a message.
 *
 * Layout becomes tables: flex, simple grids, and boxes with padding, a background, a border or a size.
 * Styles are inlined, in terms email clients share; states and media queries go in a `<style>` in the head.
 * Rejects for a style with no equivalent in email, and for any error while rendering.
 */
export async function render(email: Component.Node): Promise<Output> {
  const { css, head, html } = await renderToString(email, {
    inline: true,
    markers: false
  });

  if (!html.startsWith('<html') || !html.includes('</head>'))
    throw new Error('render() needs a whole document - wrap it in <Email>.');

  const root = parse(html);
  const sheet = sheetOf(css);

  lower(root, sheet.vars, sheet.plain);

  const rules = sheet.write();

  reclass(root, rules, sheet.names);

  const style = rules && `<style>${rules}</style>`;
  const page = serialize(root).replace(
    '</head>',
    () => `${head}${style}</head>`
  );

  return { html: DOCTYPE + page, text: toText(page) };
}
