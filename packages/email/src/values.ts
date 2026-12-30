import { split, type Style } from './markup';

export interface Scope {
  /** Classes whose rules were inlined. */
  plain: Set<string>;
  /** Custom properties in reach. */
  vars: Style;
  rtl: boolean;
  /** Type an ancestor set, which Outlook does not carry into a table. */
  type: Style;
  /** Most px the content can be wide, where an ancestor sets a limit. */
  room?: number;
  /** Long words are left alone: in a row or cell, or where the author chose how text wraps. */
  whole?: boolean;
  /** What renders, but not well in every client. */
  warnings: string[];
}

const FORBIDDEN =
  /^(?:position|top|right|bottom|left|inset.*|float|transform|translate|rotate|scale|offset.*|order|columns|column-(?:count|width|span)|writing-mode|clip-path|mask.*|flex-flow|place-.*|justify-(?:items|self)|grid|grid-(?!template-columns$).*)$/;
const NEUTRAL = /^(?:none|auto|static|relative|initial|normal|0)$/;
const INERT = /^(?:transition|animation|will-change|z-index)/;
const FUNCTION = /(?:^|[\s,(])(calc|min|max|clamp|light-dark|env)\(/;
const VIEWPORT = /(?:^|[\s,(-])[\d.]+(?:[dsl]?v(?:h|w|min|max|i|b))\b/;
const LENGTHS =
  /^(?:margin|padding|border(?!-image)|gap|(?:row|column)-gap|(?:min-|max-)?(?:width|height)|font-size|line-height)/;
const DISPLAY =
  /^(?:none|block|inline|inline-block|flex|inline-flex|grid|list-item|(?:inline-)?table.*)$/;

export function fail(what: string, where?: string): never {
  throw new Error(
    `${what}${where ? ` on ${where}` : ''} has no equivalent in email.`
  );
}

function resolve(value: string, vars: Style, where: string, depth = 0): string {
  return value.replace(
    /var\(\s*(--[\w-]+)\s*(?:,((?:[^()]|\([^()]*\))*))?\)/g,
    (_, name: string, fallback?: string) => {
      const found = vars.get(name) ?? fallback?.trim();

      if (found === undefined || depth > 9)
        throw new Error(
          `${name} on ${where} has no value to write in an email.`
        );

      return resolve(found, vars, where, depth + 1);
    }
  );
}

function physical(name: string, value: string, rtl: boolean) {
  const [start, end] = rtl ? ['right', 'left'] : ['left', 'right'];
  const sides: Record<string, string> = {
    'block-start': 'top',
    'block-end': 'bottom',
    'inline-start': start,
    'inline-end': end
  };
  const size = /^((?:min-|max-)?)(inline|block)-size$/.exec(name);

  if (size)
    return [[size[1] + (size[2] == 'inline' ? 'width' : 'height'), value]];

  if (name == 'text-align' && /^(?:start|end)$/.test(value))
    return [[name, value == 'start' ? start : end]];

  const [, box, axis, edge, part = ''] =
    /^(margin|padding|border)-(block|inline)(-start|-end)?(-\w+)?$/.exec(
      name
    ) || [];

  if (!box) return [[name, value]];
  if (edge) return [[`${box}-${sides[axis + edge]}${part}`, value]];

  const [first, second = first] =
    box == 'border' ? [value] : split(value, /^\s$/);

  return [
    [`${box}-${sides[`${axis}-start`]}${part}`, first],
    [`${box}-${sides[`${axis}-end`]}${part}`, second]
  ];
}

/** Declarations in terms email clients share: no variables, `rem` or logical names. Throws for what has none. */
export function normalize(given: Style, scope: Scope, where: string): Style {
  const output: Style = new Map();

  for (const [name, source] of given) {
    if (name.startsWith('--') || INERT.test(name)) continue;

    const value = resolve(source, scope.vars, where)
      .replace(/\s*!important$/, '')
      .replace(
        /(^|[\s,(-])(\d*\.?\d+)rem\b/g,
        (_, before: string, size: string) =>
          `${before}${+(+size * 16).toFixed(2)}px`
      );

    if (FORBIDDEN.test(name)) {
      if (NEUTRAL.test(value)) continue;
      fail(name, where);
    }

    if (LENGTHS.test(name) && value.replace(/\(.*\)/, '').includes(','))
      throw new Error(
        `${name}: ${value} on ${where} is not valid CSS. A list of sizes works in style(), but an inline style needs a string such as '12px 24px'.`
      );

    const [, unusable] = FUNCTION.exec(value) || [];

    if (unusable) fail(`${unusable}()`, where);
    if (VIEWPORT.test(value)) fail(`${name}: ${value}`, where);
    if (name == 'display' && !DISPLAY.test(value))
      fail(`${name}: ${value}`, where);

    for (const [key, each] of physical(name, value, scope.rtl)) {
      output.delete(key);
      output.set(key, each);
    }
  }

  return output;
}

export function pixels(value: string | undefined) {
  const [, size] = /^(-?\d*\.?\d+)(?:px)?$/.exec(value || '') || [];

  return size === undefined || (+size && !value!.endsWith('px'))
    ? undefined
    : +size;
}

/** Top, right, bottom and left of `margin` or `padding`. */
export function sides(style: Style, box: 'margin' | 'padding') {
  let edges: (string | undefined)[] = [];

  for (const [name, value] of style)
    if (name == box) {
      const [top, right = top, bottom = top, left = right] = split(
        value,
        /^\s$/
      );

      edges = [top, right, bottom, left];
    } else {
      const at = ['top', 'right', 'bottom', 'left'].indexOf(
        name.slice(box.length + 1)
      );

      if (at >= 0 && name.startsWith(box)) edges[at] = value;
    }

  return [0, 1, 2, 3].map((at) => edges[at]);
}
