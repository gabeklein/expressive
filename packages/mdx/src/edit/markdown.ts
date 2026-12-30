import { BLANK } from './blank';
import type { Kind } from './insert';
import type { Block, Mark, Ranges, Run } from './ranges';

/** A character of a block and its source, or something kept whole. */
export interface Unit {
  text: string;
  source: string;
  marks: Mark[];
  run?: number;
  /** Typed, or no longer code, so its source may need escaping. */
  fresh?: boolean;
  glue?: boolean;
}

export type Tag = 'strong' | 'em' | 'del' | 'code' | 'a';
export type Point = { run: number; offset: number };
export type Op =
  | { type: 'text'; run: number; text: string }
  | { type: 'replace'; from: Point; to: Point; text: string }
  | { type: 'format'; from: Point; to: Point; tag: Tag; href?: string }
  /** Starts a new paragraph or list item in place of what is between two points. */
  | { type: 'split'; from: Point; to: Point }
  /** Joins a block to the one before it. */
  | { type: 'join'; block: number }
  /** Adds a block after another or, without one, at the end of the page. */
  | {
      type: 'insert';
      after?: number;
      kind: Kind;
      /** Of code. */
      text?: string;
      lang?: string;
    };

type Inline = Exclude<Op, { type: 'split' | 'join' | 'insert' }>;

const SYNTAX = /[\\`*_{}[\]<>&~|]/g;
const PUNCTUATION = /[!-/:-@[-`{-~]/g;
const DELIMITERS: Record<string, string[]> = {
  strong: ['**', '__'],
  em: ['*', '_'],
  del: ['~~']
};

export class Refused extends Error {}

export const blockOf = (page: Ranges, run: number) =>
  page.blocks.findIndex((block) => block.pieces.some((x) => x.run == run));

export function unitsOf(
  { pieces }: Block,
  runs: Run[],
  source: string
): Unit[] {
  return pieces.flatMap(({ run, source: raw, marks, glue }): Unit[] => {
    if (run == undefined) return [{ text: '', source: raw, marks, glue }];

    const { text, at } = runs[run]!;

    return text.split('').map((char, i) => ({
      text: char,
      source: source.slice(at[i], at[i + 1]),
      marks,
      run
    }));
  });
}

const hrefOf = ({ href }: Mark) => {
  try {
    return decodeURI(href!);
  } catch {
    return href;
  }
};
export const keyOf = (mark: Mark) =>
  mark.tag == 'a' ? `a ${hrefOf(mark)}` : mark.tag;

/** Whether a link is only an address in the text, which is one by itself. */
export const isBare = (mark: Mark) => mark.tag == 'a' && !mark.open;

/** What a block shows, whichever way it is spelled. */
export function flatten(units: Unit[]) {
  const flat: [string, string][] = [];

  for (const { text, source, marks, glue } of units) {
    if (glue) continue;

    const keys = [
      text ? '' : 'kept',
      ...marks
        .filter((x) => !isBare(x))
        .map(keyOf)
        .sort()
    ].join();
    const last = flat.at(-1);

    if (text && last?.[1] == keys) last[0] += text;
    else flat.push([text || source, keys]);
  }

  return JSON.stringify(flat);
}

/** What a page's blocks show. */
export const flatsOf = (page: Ranges, source: string) =>
  page.blocks.map((block) => flatten(unitsOf(block, page.runs, source)));

export const blank = () =>
  BLANK.split('').map((text): Unit => ({ text, source: text, marks: [] }));

const isSpace = ({ text, source, glue }: Unit) =>
  text ? !text.trim() : (glue ? /^[\s>]*$/ : /^\\?\s+$/).test(source);

/** Units without space or line breaks at either end, or an empty paragraph if nothing is left. */
export function trimmed(units: Unit[]) {
  const start = units[0]?.glue && !isSpace(units[0]) ? 1 : 0;
  let [from, to] = [start, units.length];

  while (from < to && isSpace(units[from]!)) from++;
  while (to > from && isSpace(units[to - 1]!)) to--;

  return [
    ...units.slice(0, start),
    ...(from == to ? blank() : normalize(units.slice(from, to)))
  ];
}

/** Moves space out of the ends of marks, which can't have it there, joins a new mark to one beside it, and keeps links whole. */
export function normalize(units: Unit[]) {
  const without = (unit: Unit, mark: Mark) => ({
    ...unit,
    marks: unit.marks.filter((x) => x != mark)
  });
  const out = [...units];

  for (let i = 1; i < out.length; i++)
    for (const mark of out[i]!.marks) {
      const beside = out[i - 1]!.marks.find(
        (x) => x != mark && !isBare(x) && keyOf(x) == keyOf(mark)
      );

      if (!beside || (mark.id > 0 && beside.id > 0)) continue;

      for (let n = i; out[n]?.marks.includes(mark); n++)
        out[n] = {
          ...out[n]!,
          marks: out[n]!.marks.map((x) => (x == mark ? beside : x))
        };
    }

  for (const link of new Set(out.flatMap((x) => x.marks))) {
    if (link.tag != 'a') continue;

    const inside = out.filter((x) => x.marks.includes(link));

    for (const mark of new Set(inside.flatMap((x) => x.marks))) {
      const has = (x: Unit) => x.marks.includes(mark);

      if (inside.every(has) || out.every((x) => !has(x) || inside.includes(x)))
        continue;

      const own = { ...mark };

      for (const unit of inside)
        out[out.indexOf(unit)] = {
          ...unit,
          marks: unit.marks.map((x) => (x == mark ? own : x))
        };
    }
  }

  for (const mark of new Set(out.flatMap((x) => x.marks))) {
    if (!DELIMITERS[mark.tag]) continue;

    for (let i = 0; i < out.length; i++) {
      if (!out[i]!.marks.includes(mark)) continue;

      let end = i;
      while (out[end]?.marks.includes(mark)) end++;

      const blank = (n: number) =>
        out[n]!.glue || (!!out[n]!.text && !out[n]!.text.trim());

      for (let n = i; n < end && blank(n); n++) out[n] = without(out[n]!, mark);
      for (
        let n = end - 1;
        n >= i && out[n]!.marks.includes(mark) && blank(n);
        n--
      )
        out[n] = without(out[n]!, mark);
      i = end - 1;
    }
  }

  return out;
}

/** The source of a block: as it was where nothing changed. */
export function write(units: Unit[]) {
  const open: Mark[] = [];
  let out = '';

  const reach = (mark: Mark, from: number) => {
    if (mark.tag == 'code') return -1;
    let n = from;
    while (units[n]?.marks.includes(mark)) n++;
    return n;
  };

  units.forEach(({ source, marks }, i) => {
    const ended = open.findIndex((x) => !marks.includes(x));

    if (ended >= 0) while (open.length > ended) out += open.pop()!.close;

    const opening = marks
      .filter((x) => !open.includes(x))
      .map((mark, order) => ({ mark, order, end: reach(mark, i) }))
      .sort((a, b) => b.end - a.end || a.order - b.order);

    for (const { mark } of opening) {
      out += mark.open;
      open.push(mark);
    }

    out += source;
  });

  while (open.length) out += open.pop()!.close;

  return out;
}

/** The source of a block, then the same with what would start something else escaped. */
export function spellings(units: Unit[]) {
  const source = write(units);
  const number = /^\d+(?=[.)])/.exec(source)?.[0];

  return [
    source,
    number ? `${number}\\${source.slice(number.length)}` : `\\${source}`
  ];
}

/** An address to put in a link, or nothing if it isn't one to put in a page. */
export function address(href: string) {
  href = href.trim();
  if (!href || /[\0-\x1f]/.test(href)) return;

  const scheme = /^([a-z][a-z\d+.-]*):/i.exec(href)?.[1]?.toLowerCase();
  if (scheme && !['http', 'https', 'mailto', 'tel'].includes(scheme)) return;

  return href
    .replace(/[\s<>\\]/g, (x) => encodeURI(x))
    .replace(/[()]/g, (x) => (x == '(' ? '%28' : '%29'));
}

/** Where two points are among a block's units, held to the runs they name. */
export function between(
  units: Unit[],
  runs: Run[],
  { from, to, type }: Extract<Op, { from: Point }>
) {
  const [start, end] = [from, to].map(
    ({ run, offset }) =>
      units.findIndex((x) => x.run == run) +
      Math.max(0, Math.min(offset, runs[run]!.text.length))
  ) as [number, number];

  if (!(start <= end)) throw new Refused('That selection is back to front.');

  if (
    type != 'format' &&
    units.slice(start, end).some((x) => !x.text && !x.glue)
  )
    throw new Refused(
      "A component can't be deleted here - delete it in the file."
    );

  return [start, end] as [number, number];
}

function* change(op: Inline, units: Unit[], runs: Run[]): Generator<Unit[]> {
  if (op.type == 'format') {
    const { tag } = op;
    let [from, to] = between(units, runs, op);

    const has = (unit: Unit) => unit.marks.some((x) => x.tag == tag);

    while (
      from < to &&
      !units[from]!.text.trim() &&
      !units[from]!.source.trim()
    )
      from++;
    while (
      to > from &&
      !units[to - 1]!.text.trim() &&
      !units[to - 1]!.source.trim()
    )
      to--;

    const inside = units.slice(from, to);
    const texts = inside.filter(
      (x) => x.text.trim() && !BLANK.includes(x.text)
    );

    if (!texts.length) throw new Refused('Select some text first.');

    const remove = texts.every(has) && !(tag == 'a' && op.href);

    if (remove && tag == 'a' && inside.some((x) => x.marks.some(isBare)))
      throw new Refused('An address is always a link.');

    const isCut = (unit: Unit, i: number) =>
      (i < from || i >= to) &&
      unit.marks.some(
        (x) => isBare(x) && inside.some((y) => y.marks.includes(x))
      );

    if (units.some(isCut))
      throw new Refused('Select the whole address to format it.');

    if (!remove && tag == 'code' && inside.some((x) => !x.text && !x.glue))
      throw new Refused("A component can't go in code.");

    const href = tag == 'a' && !remove ? address(op.href ?? '') : undefined;

    if (tag == 'a' && !remove && !href)
      throw new Refused("That address can't be linked.");

    const ticks = '`'.repeat(
      1 +
        Math.max(
          0,
          ...(
            inside
              .map((x) => x.text)
              .join('')
              .match(/`+/g) ?? []
          ).map((x) => x.length)
        )
    );
    const delimiters =
      tag == 'code' ? [ticks] : tag == 'a' ? ['['] : DELIMITERS[tag]!;

    for (const open of delimiters) {
      const mark: Mark = {
        id: -1,
        tag,
        href,
        open,
        close: href == undefined ? open : `](${href})`
      };

      yield units.map((unit, i) => {
        if (i < from || i >= to) return unit;
        const marks = unit.marks.filter((x) => x.tag != tag);

        if (remove)
          return {
            ...unit,
            marks,
            fresh: unit.fresh || (tag == 'code' && !!unit.text.trim())
          };

        const isCode = tag == 'code' && unit.text && unit.text != '\n';

        return {
          ...unit,
          marks: [...marks, mark],
          ...(isCode && { source: unit.text, fresh: false })
        };
      });
    }

    return;
  }

  if (op.type == 'text') {
    const at = units.findIndex((x) => x.run == op.run);
    const before = runs[op.run]!.text;

    for (const text of new Set([
      op.text,
      op.text.trimEnd(),
      op.text.trimStart(),
      op.text.trim()
    ])) {
      let head = 0;
      let tail = 0;

      while (
        head < before.length &&
        head < text.length &&
        before[head] == text[head]
      )
        head++;
      while (
        tail < before.length - head &&
        tail < text.length - head &&
        before.at(-1 - tail) == text.at(-1 - tail)
      )
        tail++;

      yield insert(
        units,
        at + head,
        at + before.length - tail,
        text.slice(head, text.length - tail),
        units[at]!
      );
    }

    return;
  }

  const [from, to] = between(units, runs, op);
  const next = insert(
    units,
    from,
    to,
    op.text,
    units[from]?.run == op.from.run ? units[from]! : units[from - 1]!
  );

  yield normalize(next);
  yield trimmed(next);
}

function insert(
  units: Unit[],
  from: number,
  to: number,
  text: string,
  { marks, run }: Unit
): Unit[] {
  const isCode = marks.some((x) => x.tag == 'code');
  const typed = text
    .split('')
    .map((char) => ({ text: char, source: char, marks, run, fresh: !isCode }));

  return [...units.slice(0, from), ...typed, ...units.slice(to)];
}

export interface Applied {
  source: string;
  page: Ranges;
  block: number;
  /** What was typed as written, which can lack spaces at its ends. */
  text?: string;
}

/** Applies a change, trying the plainest spelling first, and reads the page again to be sure nothing else changed. */
export async function apply(
  op: Inline,
  page: Ranges,
  source: string,
  read: (source: string) => Promise<Ranges | undefined>
): Promise<Applied> {
  const runs = op.type == 'text' ? [op.run] : [op.from.run, op.to.run];
  const index = blockOf(page, runs[0]!);
  const block = page.blocks[index];

  if (!block || blockOf(page, runs.at(-1)!) != index)
    throw new Refused('This only works within one paragraph.');

  const flats = flatsOf(page, source);
  const units = unitsOf(block, page.runs, source);

  for (const next of change(op, units, page.runs)) {
    const isEmpty = !next.some((x) => x.text.trim() || (!x.text && !x.glue));
    const wanted = isEmpty
      ? trimmed(next)
      : op.type == 'format'
        ? normalize(next)
        : next;

    const expected = flats.with(index, flatten(wanted)).join('\n');
    const tried = new Set<string>();

    for (const escape of [undefined, SYNTAX, PUNCTUATION]) {
      const escaped = wanted.map((x) =>
        x.fresh
          ? { ...x, source: escape ? x.text.replace(escape, '\\$&') : x.text }
          : x
      );

      for (const text of spellings(escaped)) {
        if (tried.has(text)) continue;
        tried.add(text);

        const spelled =
          source.slice(0, block.start) + text + source.slice(block.end);
        const found = await read(spelled).catch(() => undefined);

        if (
          found?.shape == page.shape &&
          flatsOf(found, spelled).join('\n') == expected
        )
          return {
            source: spelled,
            page: found,
            block: index,
            ...(op.type == 'text' && {
              text: wanted
                .filter((x) => x.run == op.run)
                .map((x) => x.text)
                .join('')
            })
          };
      }
    }
  }

  throw new Refused(
    op.type == 'format'
      ? "Markdown can't format exactly this selection."
      : "Markdown can't hold this text here."
  );
}
