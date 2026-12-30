import type { Element } from './markup';
import { fail } from './values';

const UNUSABLE =
  /^(?:audio|button|canvas|embed|fieldset|form|iframe|input|math|object|script|select|svg|textarea|video)$/;
// Gmail reads structured data for its actions and highlights.
const DATA = 'application/ld+json';
const LINKS = ['href', 'src', 'background'];
// A scheme, an anchor, or a placeholder the mail service fills in, such as `{{url}}`.
const ABSOLUTE = /^(?:(?!javascript:)[a-z][a-z\d+.-]*:|#|[^\w./?-])/i;
// `localhost:3000/a` reads as a scheme, but is a host that lacks one.
const HOST = /^(?:localhost|[\w-]+(?:\.[\w-]+)+):\d+(?:[/?#]|$)/i;
const COLOR = /(?:^|[\s,(])((?:ok)?l(?:ab|ch)|hwb|color|color-mix)\(/;
// Bytes of HTML Gmail shows before it cuts a message off.
const LIMIT = 102_000;

const said = new Set<string>();

function absolute(url: string, what: string, where: string) {
  const given = url.trim();

  if (HOST.test(given) || !ABSOLUTE.test(given))
    throw new Error(
      `${what} on ${where} needs an absolute URL - an email has no page to resolve it against.`
    );
}

/** Throws for an element or link that cannot work in an email. */
export function check(
  { attributes, style, tag }: Element,
  where: string,
  warnings: string[]
) {
  if (UNUSABLE.test(tag) && attributes.get('type') != DATA) {
    if (tag == 'button')
      throw new Error(
        `${where} does nothing in an email. Use Button, which is a link.`
      );

    fail(where);
  }

  for (const name of LINKS) {
    const url = attributes.get(name);

    if (url !== undefined) absolute(url, `${name}="${url}"`, where);
  }

  if (tag == 'a' && !['href', 'id', 'name'].some((key) => attributes.has(key)))
    throw new Error(`${where} has no href, so it links nowhere.`);

  if (tag == 'img' && !attributes.has('alt'))
    warnings.push(
      `${where} with src="${attributes.get('src')}" has no alt, which shows while images are blocked. Use alt="" for decoration.`
    );

  for (const [name, value] of style) {
    for (const [, url] of value.matchAll(/url\(\s*["']?([^"')]*)/g))
      absolute(url, `${name}: url(${url})`, where);

    if (COLOR.test(value))
      warnings.push(
        `${name}: ${value} on ${where} is ignored by many email clients. Use hex or rgb().`
      );
  }
}

export function checkSize(html: string, warnings: string[]) {
  const size = new TextEncoder().encode(html).length;

  if (size > LIMIT)
    warnings.push(
      `This email is ${Math.ceil(size / 1000)} KB. Gmail cuts a message off after ${LIMIT / 1000} KB.`
    );
}

export function warn(warnings: string[]) {
  for (const message of warnings)
    if (!said.has(message)) {
      said.add(message);
      console.warn(message);
    }
}
