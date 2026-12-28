import { renderToString } from '@expressive/dom/server';
import type { Component } from '@expressive/mvc';

import { toText } from './text';

const DOCTYPE =
  '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">';

const PLAIN = /^\/\*[^*]*\*\/\.([\w-]+)\{.*\}$/;
const ORDER = /^\/\*[^*]*\*\//;
const STRAY =
  /(?:<tr\b[^>]*>|<\/t[dh]>)(?!\s*(?:<t[dh]\b|<\/tr>|<!--))\s*(?:<([a-z]\w*))?/gi;

const said = new Set<string>();

interface Output {
  /** The whole document, doctype included. */
  html: string;
  /** What `html` reads as, for the plain-text part. */
  text: string;
}

/**
 * Render an `<Email>` to the HTML and plain-text parts of a message.
 *
 * Styles are inlined; states and media queries go in a `<style>` in the head.
 * An error while rendering rejects, so a broken email is never returned.
 * Content placed straight in a table row is warned of, once for each kind.
 */
export async function render(email: Component.Node): Promise<Output> {
  const { css, head, html } = await renderToString(email, {
    inline: true,
    markers: false
  });
  const end = html.indexOf('</head>');

  if (!html.startsWith('<html') || end < 0)
    throw new Error('render() needs a whole document - wrap it in <Email>.');

  const inlined = new Set<string>();
  const kept: string[] = [];

  for (const rule of css.split('\n')) {
    const plain = PLAIN.exec(rule);

    if (plain) inlined.add(plain[1]);
    else if (rule) kept.push(rule.replace(ORDER, ''));
  }

  const sheet = kept.length ? `<style>${kept.join('\n')}</style>` : '';
  const page = html.slice(0, end) + head + sheet + html.slice(end);
  const output = DOCTYPE + unclassed(page, inlined);

  inspect(output);

  return { html: output, text: toText(output) };
}

function unclassed(html: string, inlined: Set<string>) {
  return html.replace(
    /(<[a-z][^>]*?) class="([^"]*)"/g,
    (_, before: string, names: string) => {
      const rest = names.split(' ').filter((name) => !inlined.has(name));

      return rest.length ? `${before} class="${rest.join(' ')}"` : before;
    }
  );
}

function inspect(html: string) {
  for (const [, tag] of html.matchAll(STRAY)) {
    const what = tag ? `<${tag.toLowerCase()}>` : 'Text';

    if (said.has(what)) continue;

    said.add(what);
    console.warn(
      `${what} is directly in a table row, so clients move it out of the table. Wrap it in a <Column>.`
    );
  }
}
