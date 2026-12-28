export type Style = Map<string, string>;

export interface Element {
  tag: string;
  attributes: Map<string, string>;
  classes: string[];
  style: Style;
  children: Node[];
  /** The one cell of a table that stands for a box, when nothing is on the table itself. */
  cell?: Element;
}

/** A string is markup kept as written: text, or a comment. */
export type Node = Element | string;

export const TOKEN =
  /<!--[\s\S]*?-->|<![^>]*>|<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+|</gi;
export const VOID =
  /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|wbr)$/;

const RAW = /^(?:script|style)$/;
const ATTRIBUTE = /([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g;
const ENTITIES = new Map([
  ['amp', '&'],
  ['apos', "'"],
  ['gt', '>'],
  ['lt', '<'],
  ['nbsp', '\xA0'],
  ['quot', '"']
]);

export function decode(value: string) {
  return value.replace(
    /&(?:#(\d{1,6})|#x([\da-f]{1,5})|([a-z]+));/gi,
    (match, decimal?: string, hex?: string, name?: string) =>
      name
        ? (ENTITIES.get(name) ?? match)
        : String.fromCodePoint(decimal ? +decimal : parseInt(hex!, 16))
  );
}

function encode(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/\xA0/g, '&nbsp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Split at `separator`, but not inside quotes or parentheses. */
export function split(value: string, separator: RegExp) {
  const parts: string[] = [];
  let part = '';

  for (const [token] of value.matchAll(
    /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:"[^"]*"|'[^']*'|\([^()]*(?:\([^()]*\)[^()]*)*\)|[^()"'])*\)|[\s\S]/g
  ))
    if (separator.test(token)) {
      parts.push(part);
      part = '';
    } else part += token;

  return [...parts, part].map((each) => each.trim()).filter(Boolean);
}

export function declarations(value: string): Style {
  const style: Style = new Map();

  for (const each of split(value, /^;$/)) {
    const at = each.indexOf(':');
    const name = each.slice(0, at).trim();

    style.delete(name);
    style.set(name, each.slice(at + 1).trim());
  }

  return style;
}

export function write(style: Style) {
  return Array.from(style, ([name, value]) => `${name}: ${value};`).join(' ');
}

export function create(
  tag: string,
  attributes: Record<string, string | undefined> = {},
  style: Style = new Map(),
  children: Node[] = []
): Element {
  const given = Object.entries(attributes).filter(
    (entry): entry is [string, string] => entry[1] !== undefined
  );

  return { tag, attributes: new Map(given), classes: [], style, children };
}

export function parse(html: string) {
  const root = create('');
  const open = [root];
  const tokens = new RegExp(TOKEN);

  for (let match; (match = tokens.exec(html));) {
    const [token, closing, name, source] = match;
    const parent = open[open.length - 1];

    if (!name) {
      parent.children.push(token);
      continue;
    }

    const tag = name.toLowerCase();

    if (closing) {
      const at = open.findLastIndex((element) => element.tag == tag);

      if (at > 0) open.length = at;
      continue;
    }

    const element = create(tag);

    for (const [, key, double, single, bare] of source.matchAll(ATTRIBUTE)) {
      const value = decode(double ?? single ?? bare ?? '');

      if (key == 'class') element.classes = value.split(/\s+/).filter(Boolean);
      else if (key == 'style') element.style = declarations(value);
      else element.attributes.set(key, value);
    }

    parent.children.push(element);

    if (RAW.test(tag)) {
      const end = html.indexOf(`</${tag}`, tokens.lastIndex);
      const until = end < 0 ? html.length : end;

      element.children.push(html.slice(tokens.lastIndex, until));
      tokens.lastIndex = until;
      open.push(element);
    } else if (!VOID.test(tag)) open.push(element);
  }

  return root;
}

export function serialize(node: Node): string {
  if (typeof node == 'string') return node;

  const { attributes, children, classes, style, tag } = node;
  const content = children.map(serialize).join('');

  if (!tag) return content;

  let open = `<${tag}`;

  for (const [name, value] of attributes) open += ` ${name}="${encode(value)}"`;

  if (classes.length) open += ` class="${encode(classes.join(' '))}"`;
  if (style.size) open += ` style="${encode(write(style))}"`;

  return VOID.test(tag) ? `${open}>` : `${open}>${content}</${tag}>`;
}
