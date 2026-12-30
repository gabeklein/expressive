import { check } from './check';
import {
  create,
  decode,
  type Element,
  type Node,
  serialize,
  split,
  type Style
} from './markup';
import { fail, normalize, pixels, type Scope, sides } from './values';

type Item = {
  nodes: Node[];
  cell?: Element;
  grow: number;
  width?: string;
  align?: string;
  length: number;
};

type Flow = {
  column: boolean;
  gap: [row: number, column: number];
  justify: string;
  align: string;
  tracks?: string[];
};

const BLOCK =
  /^(?:address|article|aside|div|figcaption|footer|header|main|nav|search|section)$/;
const NATIVE = /^(?:body|li|t[dh])$/;
const LAYOUT =
  /^(?:gap|row-gap|column-gap|flex-direction|flex-wrap|justify-content|align-items|align-content|grid-template-columns)$/;
const ITEM = /^(?:flex|flex-grow|flex-shrink|flex-basis|align-self)$/;
const OUTER = /^(?:margin|(?:min-|max-)?width$|display$)/;
const BOX =
  /^(?:padding|background|border|box-shadow$|overflow|(?:min-|max-)?height$)/;
const BOXED =
  /^(?:padding|background|border(?!-radius|-collapse|-spacing)|(?:min-|max-)?(?:width|height)$)/;
const TYPE = ['font-family', 'font-size', 'color'];
// Flex keeps a short label on one line beside something that grows; a table would wrap it.
const LABEL = 40;
// Font size and margins browsers give text blocks, in em.
const TEXT: Record<string, [size: number, block: number, inline?: number]> = {
  p: [1, 1],
  h1: [2, 0.67],
  h2: [1.5, 0.83],
  h3: [1.17, 1],
  h4: [1, 1.33],
  h5: [0.83, 1.67],
  h6: [0.67, 2.33],
  pre: [0.8125, 1],
  figure: [1, 1, 40],
  blockquote: [1, 1, 40]
};
const VERTICAL: Record<string, string> = {
  normal: 'top',
  stretch: 'top',
  start: 'top',
  'flex-start': 'top',
  center: 'middle',
  end: 'bottom',
  'flex-end': 'bottom',
  baseline: 'baseline'
};
const HORIZONTAL: Record<string, string | undefined> = {
  normal: '',
  stretch: '',
  start: '',
  'flex-start': '',
  left: '',
  center: 'center',
  end: 'right',
  'flex-end': 'right',
  right: 'right',
  baseline: ''
};

/** A class for one part of a rule, told apart from a class of the author's until the rules are written. */
const part = (name: string, of: string) => `${name}\0${of}`;

function take(style: Style, name: string) {
  const value = style.get(name);

  style.delete(name);
  return value;
}

function drop(style: Style, names: RegExp) {
  for (const name of [...style.keys()])
    if (names.test(name)) style.delete(name);
}

function pick(style: Style, names: RegExp, not?: RegExp): Style {
  return new Map(
    [...style].filter(([name]) => names.test(name) && !not?.test(name))
  );
}

/** An element as its author knows it - by the rule that styles it, where there is one. */
export function nameOf(
  { classes, tag }: Pick<Element, 'classes' | 'tag'>,
  { plain }: Pick<Scope, 'plain'>
) {
  const [, owner, rule] =
    classes
      .map(
        (name) =>
          /^([A-Z][A-Za-z\d$]*)_(\w+)/.exec(name) ||
          (plain.has(name) ? /^([A-Z][A-Za-z\d$]*)-/.exec(name) : null)
      )
      .find(Boolean) || [];

  return `<${tag}${rule ? ` _${rule}` : ''}>${owner ? ` in ${owner}` : ''}`;
}

const WRAP = /^(?:word-break|overflow-wrap|white-space)$/;

/** Text such as a printed URL, which would hold the email wider than a phone. */
const unbroken = (node: Node) =>
  typeof node == 'string' &&
  !node.startsWith('<') &&
  /\S{30}/.test(decode(node));

function table(
  attributes: Record<string, string | undefined>,
  rows: Element[],
  style?: Style
) {
  return create(
    'table',
    {
      role: 'presentation',
      border: '0',
      cellpadding: '0',
      cellspacing: '0',
      ...attributes
    },
    style,
    [create('tbody', {}, undefined, rows)]
  );
}

const row = (...cells: Element[]) => create('tr', {}, undefined, cells);

function typed(cell: Element, scope: Scope) {
  for (const [name, value] of scope.type)
    if (!cell.style.has(name) && !cell.style.has('font'))
      cell.style.set(name, value);

  return cell;
}

/** Classes a condition or the author may use - not those whose rule was inlined. */
function marks({ classes }: Element, { plain }: Scope) {
  return classes.filter((name) => !plain.has(name));
}

function within(element: Element, scope: Scope): Scope {
  const dir = element.attributes.get('dir');
  const own = [...element.style].filter(([name]) => name.startsWith('--'));

  return {
    plain: scope.plain,
    room: scope.room,
    type: scope.type,
    warnings: scope.warnings,
    whole: scope.whole,
    rtl: dir ? dir == 'rtl' : scope.rtl,
    vars: own.length ? new Map([...scope.vars, ...own]) : scope.vars
  };
}

function inherit(scope: Scope, style: Style): Scope {
  const type = new Map(scope.type);

  if (style.has('font')) TYPE.slice(0, 2).forEach((name) => type.delete(name));

  for (const name of TYPE) {
    const value = style.get(name);

    if (value && name == 'font-size' && pixels(value) === undefined)
      type.delete(name);
    else if (value) type.set(name, value);
  }

  return { ...scope, room: roomIn(style, scope), type };
}

/** The width left to a box's content. */
function roomIn(style: Style, { room = Infinity }: Scope) {
  const box = edges(style);
  const [, right, , left] = sides(style, 'margin').map(
    (edge) => pixels(edge) || 0
  );
  const own = Math.min(
    ...['width', 'max-width'].map((name) => pixels(style.get(name)) || Infinity)
  );
  const inner = style.get('box-sizing') == 'border-box' ? own - box : own;
  const least = Math.min(inner, room - left - right - box);

  return least < Infinity ? least : undefined;
}

function gapOf(value: string | undefined, where: string) {
  const size = !value || value == 'normal' ? 0 : pixels(value);

  return size ?? fail(`gap: ${value}`, where);
}

function tracksOf(value: string, where: string) {
  const spread = value.replace(
    /repeat\(\s*(\d+)\s*,([^()]*)\)/g,
    (_, count: string, each: string) => Array(+count).fill(each).join(' ')
  );
  const tracks = split(spread, /^\s$/);

  if (tracks.some((track) => !/^(?:\d*\.?\d+(?:fr|px|%)|auto)$/.test(track)))
    fail(`grid-template-columns: ${value}`, where);

  return tracks;
}

function flowOf(style: Style, display: string, where: string): Flow {
  const direction = take(style, 'flex-direction') || 'row';
  const wrap = take(style, 'flex-wrap');
  const [between, across = between] = split(take(style, 'gap') || '', /^\s$/);
  const columns = take(style, 'grid-template-columns');
  const justify = take(style, 'justify-content') || 'normal';
  const align = take(style, 'align-items') || 'normal';
  const grid = display == 'grid';

  if (direction.endsWith('-reverse'))
    fail(`flex-direction: ${direction}`, where);
  if (wrap && wrap != 'nowrap') fail(`flex-wrap: ${wrap}`, where);
  if (justify != 'space-between' && HORIZONTAL[justify] === undefined)
    fail(`justify-content: ${justify}`, where);
  if (!VERTICAL[align]) fail(`align-items: ${align}`, where);

  return {
    align,
    column: grid || direction == 'column',
    gap: [
      gapOf(take(style, 'row-gap') || between, where),
      gapOf(take(style, 'column-gap') || across, where)
    ],
    justify,
    tracks:
      grid && columns && columns != 'none'
        ? tracksOf(columns, where)
        : undefined
  };
}

function lengthOf(node: Node): number {
  return typeof node == 'string'
    ? node
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/&\w+;/g, ' ')
        .trim().length
    : node.children.reduce((total, child) => total + lengthOf(child), 0);
}

function grown(style: Style) {
  const [grow, , basis] = split(take(style, 'flex') || '', /^\s$/);
  const own = take(style, 'flex-grow');

  return {
    grow: +(
      own ?? (grow == 'auto' ? 1 : /^[\d.]+$/.test(grow || '') ? grow : 0)
    ),
    basis: take(style, 'flex-basis') || basis
  };
}

function itemOf(node: Node, flow: Flow, scope: Scope): Item {
  if (typeof node == 'string')
    return { nodes: [node.trim()], grow: 0, length: lengthOf(node) };

  const where = nameOf(node, scope);
  const across = !flow.column;
  const inner = within(node, scope);

  // A table row gives a cell that can break no more than its narrowest.
  if (across || flow.tracks) inner.whole = true;

  const style = normalize(node.style, inner, where);
  const length = lengthOf(node);
  const { basis, grow } = grown(style);
  const align = take(style, 'align-self') || flow.align;
  const sized = across && (BLOCK.test(node.tag) || node.tag in TEXT);
  let width: string | undefined;

  if (!VERTICAL[align]) fail(`align-self: ${align}`, where);

  if (across && sides(style, 'margin').some((edge) => edge == 'auto'))
    fail('margin: auto in a row', where);

  if (sized) {
    const given = basis && basis != 'auto' ? basis : style.get('width');
    const size = pixels(given);

    if (size)
      width = String(
        size + (style.get('box-sizing') == 'border-box' ? 0 : edges(style))
      );
    else if (given?.endsWith('%') && given != '0%') width = given;

    if (width) style.delete('width');
  }

  const stretched = VERTICAL[align] == 'top' && !/start/.test(align);
  const fit = across ? !grow && !width : !flow.tracks && !stretched;
  const nodes = build(node, style, inner, fit);
  const [only] = nodes;
  const cell =
    stretched &&
    nodes.length == 1 &&
    typeof only == 'object' &&
    flow.justify != 'space-between'
      ? only.cell
      : undefined;

  if (cell) cell.classes.push(...(only as Element).classes);

  return { nodes, cell, grow, width, align, length };
}

function spacer(attributes: Record<string, string>, size: Style) {
  return create(
    'td',
    { 'aria-hidden': 'true', ...attributes },
    new Map([...size, ['font-size', '0']]),
    ['&nbsp;']
  );
}

function across(size: number) {
  return spacer(
    { width: String(size) },
    new Map([
      ['width', `${size}px`],
      ['min-width', `${size}px`],
      ['line-height', `${size}px`]
    ])
  );
}

function down(size: number, colspan?: number) {
  return row(
    spacer(
      { height: String(size), ...(colspan && { colspan: String(colspan) }) },
      new Map([
        ['height', `${size}px`],
        ['line-height', `${size}px`]
      ])
    )
  );
}

function arrange(element: Element, flow: Flow, scope: Scope, inline: boolean) {
  const { column, gap, justify, tracks } = flow;
  const items = element.children
    .filter((child) =>
      typeof child == 'string'
        ? lengthOf(child)
        : child.style.get('display') != 'none' || marks(child, scope).length
    )
    .map((child) => itemOf(child, flow, scope));
  const total = items.reduce((sum, { grow }) => sum + grow, 0);
  const between = !column && justify == 'space-between' && !total;
  const stacked = element.classes.map((name) => part(name, 'item'));

  function cellOf(
    { align = flow.align, cell, grow, length, nodes, width }: Item,
    at: number
  ) {
    const output = cell || create('td', {}, undefined, nodes);
    const side =
      column && !tracks
        ? HORIZONTAL[align]
        : between && at && (at == items.length - 1 ? 'right' : 'center');
    const size = tracks
      ? trackOf(tracks, at % tracks.length)
      : column
        ? undefined
        : (width ??
          (grow ? `${Math.floor((grow / total) * 100)}%` : undefined));

    if (!column || tracks) output.attributes.set('valign', VERTICAL[align]);
    if (side) output.attributes.set('align', side);
    if (size) output.attributes.set('width', size);
    if (pixels(`${size}px`)) {
      output.style.set('box-sizing', 'border-box');
      output.style.set('min-width', `${size}px`);
    }

    if (!column && total && !size && length <= LABEL)
      output.style.set('white-space', 'nowrap');

    if (!column) output.classes.push(...stacked);

    return typed(output, scope);
  }

  const cells = items.map(cellOf);
  const size = tracks ? tracks.length : column ? 1 : cells.length || 1;
  const rows: Element[] = [];

  for (let at = 0; at < cells.length; at += size) {
    const line: Element[] = [];

    for (let index = at; index < at + size; index++) {
      if (index > at && gap[1]) {
        const space = across(gap[1]);

        if (!column) space.classes.push(...stacked);
        line.push(space);
      }

      line.push(
        cells[index] || create('td', { width: trackOf(tracks!, index % size) })
      );
    }

    if (at && gap[0])
      rows.push(down(gap[0], line.length > 1 ? line.length : undefined));
    rows.push(row(...line));
  }

  const full =
    !inline &&
    (column ||
      between ||
      total > 0 ||
      items.some(({ width }) => width?.endsWith('%')));
  const side = full ? '' : HORIZONTAL[justify];
  const output = table(
    {
      width: full ? '100%' : undefined,
      align: side == 'center' ? side : undefined
    },
    rows
  );

  if (side != 'right') return output;

  for (const { attributes } of cells) attributes.set('align', 'left');

  return table({ width: '100%' }, [
    row(create('td', { align: 'right' }, undefined, [output]))
  ]);
}

function trackOf(tracks: string[], at: number) {
  const track = tracks[at];
  const total = tracks.reduce(
    (sum, each) => sum + (each.endsWith('fr') ? parseFloat(each) : 0),
    0
  );

  if (track == 'auto') return undefined;
  if (track.endsWith('fr'))
    return `${Math.floor((parseFloat(track) / total) * 100)}%`;

  return track.replace(/px$/, '');
}

function edges(style: Style) {
  const [, right, , left] = sides(style, 'padding').map(
    (edge) => pixels(edge) || 0
  );
  let border = [0, 0];

  for (const [name, value] of style) {
    const size = parseFloat(/(?:^|\s)(\d*\.?\d+)px/.exec(value)?.[1] || '0');

    if (name == 'border' || name == 'border-width') border = [size, size];
    else if (/^border-left(?:-width)?$/.test(name)) border[0] = size;
    else if (/^border-right(?:-width)?$/.test(name)) border[1] = size;
  }

  return left + right + border[0] + border[1];
}

function boxed(
  element: Element,
  style: Style,
  scope: Scope,
  fit: boolean,
  content: Node[],
  text: boolean
) {
  const { attributes, classes, tag } = element;
  const outer = pick(style, OUTER);
  const cell = create(
    'td',
    {},
    pick(style, text ? BOX : /./, text ? undefined : OUTER),
    content
  );
  const extra =
    take(cell.style, 'box-sizing') == 'border-box' ||
    style.get('box-sizing') == 'border-box'
      ? 0
      : edges(style);
  const most = pixels(outer.get('max-width'));
  const wide = pixels(outer.get('width'));
  const height = take(cell.style, 'height') || cell.style.get('min-height');

  if (tag in TEXT) {
    const margin = sides(style, 'margin').map(
      (edge, at) => edge ?? marginOf(tag, style, at)
    );

    drop(outer, /^margin/);
    outer.set('margin', margin.join(' '));
  }

  const [, right, , left] = sides(outer, 'margin');
  const align = right == 'auto' && left == 'auto' ? 'center' : undefined;

  if (text) {
    const inside = pick(
      style,
      /./,
      /^(?:margin|padding|background|border|box-|overflow|display$|(?:min-|max-)?(?:width|height)$)/
    );
    const block = create(
      tag,
      {},
      new Map([['margin', '0'], ...inside]),
      content
    );

    block.attributes = attributes;
    block.classes = classes.map((name) => part(name, 'text'));
    cell.children = [block];
  } else cell.attributes = attributes;

  if (height) {
    cell.style.delete('min-height');
    cell.style.set('height', height);
    cell.attributes.set('valign', 'top');
    if (pixels(height)) cell.attributes.set('height', String(pixels(height)));
  }

  if (most) outer.set('max-width', `${most + extra}px`);
  if (wide) outer.set('width', `${wide + extra}px`);

  const width = wide
    ? String(wide + extra)
    : outer.get('width') || (fit ? undefined : '100%');
  const output = table({ width, align }, [row(typed(cell, scope))], outer);

  output.classes = classes;
  cell.classes = classes.flatMap((name) =>
    text ? [part(name, 'cell')] : [part(name, 'cell'), part(name, 'text')]
  );

  if (!outer.size) output.cell = cell;

  const beside = [right, left].map((edge) => pixels(edge) || 0);

  if (width == '100%' && beside.some(Boolean)) {
    const [above, , below] = sides(outer, 'margin');
    const padding = `0 ${beside[0]}px 0 ${beside[1]}px`;

    drop(outer, /^margin/);

    return [
      table(
        { width },
        [row(create('td', {}, new Map([['padding', padding]]), [output]))],
        new Map([['margin', `${above || 0} 0 ${below || 0}`]])
      )
    ];
  }

  // Outlook would hold a nested box to its full max-width, past the one around it.
  if (!most || most + extra >= (scope.room ?? Infinity)) return [output];

  const ghost = serialize(
    table({ width: String(most + extra), align }, [row(create('td'))])
  );

  return [
    `<!--[if mso]>${ghost.replace(/<\/td>.*/, '')}<![endif]-->`,
    output,
    `<!--[if mso]>${ghost.replace(/.*(?=<\/td>)/, '')}<![endif]-->`
  ];
}

function marginOf(tag: string, style: Style, at: number) {
  const [size, block, inline = 0] = TEXT[tag];

  return at % 2
    ? `${inline}px`
    : `${+((pixels(style.get('font-size')) || size * 16) * block).toFixed(2)}px`;
}

function padded(element: Element, style: Style) {
  const [top, right, bottom, left] = sides(style, 'padding').map(
    (edge) => pixels(edge) || 0
  );

  if (!(top + right + bottom + left)) return;

  // Outlook ignores a link's padding: hair spaces stretched to fit stand in
  // for it. It stretches one to 5px a side at most.
  const space = (size: number, raise: string) => {
    const count = Math.max(1, Math.ceil(size / 10));
    const width = `mso-font-width:${(size / count / 2) * 100}%`;

    return `<!--[if mso]><i style="${width}${raise}" hidden>${'&#8202;'.repeat(count)}${raise ? '' : '&#8203;'}</i><![endif]-->`;
  };

  element.style.set('mso-padding-alt', '0');
  element.children = [
    space(left, `;mso-text-raise:${((top + bottom) * 3) / 4}`),
    create(
      'span',
      {},
      new Map([['mso-text-raise', `${(bottom * 3) / 4}px`]]),
      element.children
    ),
    space(right, '')
  ];
}

function build(
  element: Element,
  style: Style,
  scope: Scope,
  fit: boolean
): Node[] {
  const { attributes, tag } = element;
  const where = nameOf(element, scope);
  const classes = marks(element, scope);

  check({ ...element, style }, where, scope.warnings);

  element.classes = classes;

  const text = tag in TEXT;
  const block = BLOCK.test(tag);
  const display = take(style, 'display');
  const inner = inherit(scope, style);
  const flow = /flex|grid/.test(display || '')
    ? flowOf(style, display!, where)
    : undefined;

  inner.whole ||=
    /^(?:pre|script|t[dh])$/.test(tag) ||
    [...style.keys()].some((name) => WRAP.test(name));

  if (
    !inner.whole &&
    !flow &&
    display != 'none' &&
    element.children.some(unbroken)
  )
    style.set('word-break', 'break-word');

  drop(style, ITEM);
  drop(style, LAYOUT);

  const contents = () =>
    flow
      ? [arrange(element, flow, inner, display == 'inline-flex' || fit)]
      : element.children.flatMap((child) => visit(child, inner));

  if (flow && !block && !text && !NATIVE.test(tag))
    fail(`display: ${display}`, where);

  if (display != 'none' && (block || text)) {
    const inline = /^inline/.test(display || '');

    if (
      flow &&
      !text &&
      !style.size &&
      !classes.length &&
      !attributes.size &&
      !inline
    )
      return contents();

    if (flow || [...style.keys()].some((name) => BOXED.test(name))) {
      if (inline) style.set('display', 'inline-table');
      return boxed(
        element,
        style,
        scope,
        fit || inline,
        contents(),
        text && !flow
      );
    }
  }

  element.children = contents();
  element.classes = classes.flatMap((name) => [
    name,
    part(name, 'cell'),
    part(name, 'text')
  ]);
  element.style = style;

  if (block) element.tag = 'div';
  if (display && !flow && !(block && display == 'block'))
    style.set('display', display);
  if (display == 'none') style.set('mso-hide', 'all');
  if (/^t[dh]$/.test(tag)) typed(element, scope);
  if (tag == 'a') padded(element, style);

  if (tag == 'img')
    for (const name of ['width', 'height']) {
      const size = pixels(style.get(name));

      if (size && !attributes.has(name)) attributes.set(name, String(size));
    }

  return [element];
}

function visit(node: Node, scope: Scope): Node[] {
  if (typeof node == 'string' || /^(?:head|style)$/.test(node.tag))
    return [node];

  const inner = within(node, scope);

  return build(
    node,
    normalize(node.style, inner, nameOf(node, scope)),
    inner,
    false
  );
}

/** Rewrite a document's layout as tables, with the inline styles email clients share. */
export function lower(
  root: Element,
  vars: Style,
  plain: Set<string>,
  warnings: string[]
) {
  const scope: Scope = {
    plain,
    rtl: false,
    type: new Map(),
    vars,
    warnings
  };

  root.children = root.children.flatMap((child) => visit(child, scope));
}

/** The parts of a condition's declarations, by the suffix of the class that takes each. */
export function parts(style: Style, vars: Style, where: string) {
  const given = normalize(
    style,
    { plain: new Set(), rtl: false, type: new Map(), vars, warnings: [] },
    where
  );
  const display = given.get('display');
  const direction = take(given, 'flex-direction');
  const item: Style = new Map();

  if (direction == 'column') {
    item.set('display', 'block');
    item.set('width', '100%');
    item.set('box-sizing', 'border-box');
  } else if (direction)
    fail(`flex-direction: ${direction} in a condition`, where);

  if (display && /flex|grid/.test(display))
    fail(`display: ${display} in a condition`, where);

  for (const name of given.keys())
    if (LAYOUT.test(name) || ITEM.test(name))
      fail(`${name} in a condition`, where);

  const outer = pick(given, OUTER);
  const cell = pick(given, BOX);
  const text = pick(given, /./, new RegExp(`${OUTER.source}|${BOX.source}`));

  return [
    ['', outer],
    ['cell', cell],
    ['text', text],
    ['item', item]
  ] as const;
}
