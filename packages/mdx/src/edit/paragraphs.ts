import { BLANK } from './blank';
import {
  flatsOf,
  flatten,
  keyOf,
  normalize,
  Refused,
  unitsOf,
  write,
  type Applied,
  type Op,
  type Unit
} from './markdown';
import type { Mark, Outline, Ranges } from './ranges';

type Change = Extract<Op, { type: 'split' | 'join' }>;
type Counts = Record<'p' | 'li' | 'list', number>;

export interface Restructured extends Applied {
  caret: { block: number; offset: number };
  /** Where each block went. */
  blocks: [number, number][];
}

interface Attempt {
  sources: string[];
  /** What the blocks changed show now. */
  shows: Map<number, string[]>;
  /** In a heading, the last of those is it rather than the first. */
  isBefore?: boolean;
  allows(change: Counts): boolean;
  caret: { block: number; offset: number };
  blocks(index: number): number;
}

const ITEM = /^([ \t>]*)(?:([-*+])|(\d+)([.)]))([ \t]+)(\[[ xX]\][ \t]+)?$/;
const HEADING = /^[ \t>]*#{1,6}[ \t]+$/;
const LISTS = new Set(['ul', 'ol']);
const LOOSE = new Set(['p', 'li', ...LISTS]);
const EMPTY = flatten(blank());

function blank(): Unit[] {
  return BLANK.split('').map((text) => ({
    text,
    source: text,
    marks: [] as Mark[]
  }));
}

const isSpace = (unit?: Unit) =>
  !!unit && (unit.glue || (!!unit.text && !unit.text.trim()));

function trimmed(units: Unit[]) {
  let [from, to] = [0, units.length];

  while (isSpace(units[from])) from++;
  while (to > from && isSpace(units[to - 1])) to--;

  return from == to ? blank() : normalize(units.slice(from, to));
}

/** Units that go on with the formatting of those before them, rather than starting the same again. */
function continued(before: Unit[], units: Unit[]) {
  const open = before.at(-1)!.marks;
  const same = new Map(
    units[0]?.marks.map((mark) => [
      mark,
      open.find((x) => keyOf(x) == keyOf(mark)) ?? mark
    ])
  );

  return units.map((unit) => ({
    ...unit,
    marks: unit.marks.map((x) => same.get(x) ?? x)
  }));
}

/** The page as nested names, showing what is in it but not which paragraphs and lists hold it. */
function skeleton(
  { outline }: Ranges,
  source: string,
  shows: (block: number) => string[],
  isBefore?: boolean
) {
  const walk = (nodes: Outline[]): unknown[] =>
    nodes.flatMap((node): unknown[] => {
      if (node.block != undefined) return shows(node.block);

      const inside = walk(node.children);

      if (LOOSE.has(node.name)) return inside;
      if (/^h[1-6]$/.test(node.name)) {
        const at = isBefore ? inside.length - 1 : 0;
        return inside.map((x, i) => (i == at ? [node.name, x] : x));
      }

      return [
        [
          node.name,
          node.head,
          node.children.length ? inside : source.slice(node.start, node.end)
        ]
      ];
    });

  return JSON.stringify(walk(outline));
}

function count({ outline }: Ranges) {
  const counts: Counts = { p: 0, li: 0, list: 0 };
  const walk = (nodes: Outline[]) => {
    for (const { name, children } of nodes) {
      if (LISTS.has(name)) counts.list++;
      else if (name == 'p' || name == 'li') counts[name]++;
      walk(children);
    }
  };

  walk(outline);

  return counts;
}

/** A paragraph's source, then the same with what would start something else escaped. */
function spellings(units: Unit[]) {
  const source = write(units);
  const number = /^\d+(?=[.)])/.exec(source)?.[0];

  return [
    source,
    number ? `${number}\\${source.slice(number.length)}` : `\\${source}`
  ];
}

function split(
  op: Extract<Op, { type: 'split' }>,
  page: Ranges,
  source: string
): Attempt {
  const index = page.blocks.findIndex((block) =>
    block.pieces.some((x) => x.run == op.from.run)
  );
  const block = page.blocks[index];

  if (!block || !block.pieces.some((x) => x.run == op.to.run))
    throw new Refused('This only works within one paragraph.');

  const units = unitsOf(block, page.runs, source);
  const [from, to] = [op.from, op.to].map(
    ({ run, offset }) =>
      units.findIndex((x) => x.run == run) +
      Math.min(offset, page.runs[run]!.text.length)
  ) as [number, number];

  if (units.slice(from, to).some((x) => !x.text && !x.glue))
    throw new Refused(
      "A component can't be deleted here - delete it in the file."
    );

  const line = source.lastIndexOf('\n', block.start - 1) + 1;
  const prefix = source.slice(line, block.start);
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const item = ITEM.exec(prefix);
  const isHeading = HEADING.test(prefix);
  const isEmpty = flatten(units) == EMPTY;
  const outer = /^[ \t>]*/.exec(prefix)![0];
  const gap = eol + outer.trimEnd() + eol;
  const [head, tail] = isEmpty
    ? [blank(), blank()]
    : [trimmed(units.slice(0, from)), trimmed(units.slice(to))];
  const shown = [flatten(head), flatten(tail)];
  const after = {
    caret: { block: index + 1, offset: 0 },
    blocks: (i: number) => (i >= index ? i + 1 : i)
  };
  const put = (from: number, to: number, texts: string[]) =>
    texts.map((text) => source.slice(0, from) + text + source.slice(to));

  if (item && isEmpty) {
    const isLast = /^[ \t>]*(\r?\n[ \t>]*)?(\r?\n[ \t>]*\r?\n|$)/.test(
      source.slice(block.end)
    );

    return {
      sources: put(line, block.end, [
        outer.trimEnd() +
          eol +
          outer +
          BLANK +
          (isLast ? '' : gap.slice(0, -eol.length)),
        outer + BLANK + (isLast ? '' : gap.slice(0, -eol.length))
      ]),
      shows: new Map([[index, [EMPTY]]]),
      allows: ({ p, li, list }) =>
        li == -1 && p >= 0 && p <= 1 && Math.abs(list) <= 1,
      caret: { block: index, offset: 0 },
      blocks: (i) => i
    };
  }

  if (isHeading && shown[0] == EMPTY && !isEmpty)
    return {
      ...after,
      sources: put(line, block.end, [
        outer + BLANK + gap + prefix + write(tail)
      ]),
      shows: new Map([[index, shown]]),
      isBefore: true,
      allows: ({ p, li, list }) => p == 1 && !li && !list
    };

  if (item) {
    const [, indent, bullet, number, dot, space, task] = item;
    const next = `${eol}${indent}${bullet ?? `${Number(number) + 1}${dot}`}${space}${task ? '[ ] ' : ''}`;

    return {
      ...after,
      sources: put(
        block.start,
        block.end,
        spellings(tail).map((text) => write(head) + next + text)
      ),
      shows: new Map([[index, shown]]),
      allows: ({ p, li, list }) => li == 1 && p >= 0 && p <= 1 && !list
    };
  }

  if (outer != prefix && !isHeading)
    throw new Refused("A new paragraph can't start here.");

  return {
    ...after,
    sources: put(
      block.start,
      block.end,
      spellings(tail).map((text) => write(head) + gap + outer + text)
    ),
    shows: new Map([[index, shown]]),
    allows: ({ p, li, list }) => p == 1 && !li && !list
  };
}

function join(
  { block: index }: Extract<Op, { type: 'join' }>,
  page: Ranges,
  source: string
): Attempt {
  const [before, after] = [page.blocks[index - 1], page.blocks[index]];

  if (!before || !after)
    throw new Refused('There is no paragraph there to join.');

  const [first, second] = [before, after].map((block) =>
    unitsOf(block, page.runs, source)
  ) as [Unit[], Unit[]];
  const isEmpty = (units: Unit[]) => flatten(units) == EMPTY;
  const lineOf = (at: number) => source.lastIndexOf('\n', at - 1) + 1;
  const joined = isEmpty(second)
    ? first
    : isEmpty(first)
      ? second
      : normalize([...first, ...continued(first, second)]);
  const text = isEmpty(second)
    ? source.slice(0, before.end) + source.slice(after.end)
    : isEmpty(first)
      ? source.slice(0, lineOf(before.start)) +
        source.slice(lineOf(after.start))
      : source.slice(0, before.start) + write(joined) + source.slice(after.end);
  const keepsSecond = isEmpty(first) && !isEmpty(second);

  return {
    sources: [text],
    shows: new Map([
      [index - 1, keepsSecond ? [] : [flatten(joined)]],
      [index, keepsSecond ? [flatten(joined)] : []]
    ]),
    allows: (change) => Object.values(change).every((x) => x == 0 || x == -1),
    caret: {
      block: index - 1,
      offset: isEmpty(first)
        ? 0
        : first.reduce((sum, x) => sum + x.text.length, 0)
    },
    blocks: (i) => (i >= index ? i - 1 : i)
  };
}

/** Starts a paragraph or list item, or joins one to the one before, reading the page again to be sure nothing else changed. */
export async function restructure(
  op: Change,
  page: Ranges,
  source: string,
  read: (source: string) => Promise<Ranges | undefined>
): Promise<Restructured> {
  const { sources, shows, isBefore, allows, caret, blocks } =
    op.type == 'split' ? split(op, page, source) : join(op, page, source);
  const flats = flatsOf(page, source);
  const expected = skeleton(
    page,
    source,
    (i) => shows.get(i) ?? [flats[i]!],
    isBefore
  );
  const was = count(page);

  for (const text of sources) {
    const found = await read(text).catch(() => undefined);
    if (!found) continue;

    const now = count(found);
    const shown = flatsOf(found, text);

    if (
      allows({
        p: now.p - was.p,
        li: now.li - was.li,
        list: now.list - was.list
      }) &&
      skeleton(found, text, (i) => [shown[i]!]) == expected
    )
      return {
        source: text,
        page: found,
        block: caret.block,
        caret,
        blocks: page.blocks.map((_, i) => [i, blocks(i)])
      };
  }

  throw new Refused(
    op.type == 'split'
      ? "A new paragraph can't start here."
      : "These can't be joined - change them in the file."
  );
}
