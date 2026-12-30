import { BLANK } from './blank';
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
  | { type: 'join'; block: number };

type Inline = Exclude<Op, { type: 'split' | 'join' }>;

const SYNTAX = /[\\`*_{}[\]<>&~|]/g;
const PUNCTUATION = /[!-/:-@[-`{-~]/g;
const DELIMITERS: Record<string, string[]> = {
  strong: ['**', '__'],
  em: ['*', '_'],
  del: ['~~']
};

export class Refused extends Error {}

const blockOf = (page: Ranges, run: number) =>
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

/** What a block shows, whichever way it is spelled. */
export function flatten(units: Unit[]) {
  const flat: [string, string][] = [];

  for (const { text, source, marks, glue } of units) {
    if (glue) continue;

    const keys = [text ? '' : 'kept', ...marks.map(keyOf).sort()].join();
    const last = flat.at(-1);

    if (text && last?.[1] == keys) last[0] += text;
    else flat.push([text || source, keys]);
  }

  return JSON.stringify(flat);
}

/** What a page's blocks show. */
export const flatsOf = (page: Ranges, source: string) =>
  page.blocks.map((block) => flatten(unitsOf(block, page.runs, source)));

/** Moves space out of the ends of marks, which can't have it there, and joins a new mark to one beside it. */
export function normalize(units: Unit[]) {
  const without = (unit: Unit, mark: Mark) => ({
    ...unit,
    marks: unit.marks.filter((x) => x != mark)
  });
  const out = [...units];

  for (let i = 1; i < out.length; i++)
    for (const mark of out[i]!.marks) {
      const beside = out[i - 1]!.marks.find(
        (x) => x != mark && keyOf(x) == keyOf(mark)
      );

      if (!beside || (mark.id > 0 && beside.id > 0)) continue;

      for (let n = i; out[n]?.marks.includes(mark); n++)
        out[n] = {
          ...out[n]!,
          marks: out[n]!.marks.map((x) => (x == mark ? beside : x))
        };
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
    let n = from;
    while (units[n]?.marks.includes(mark)) n++;
    return mark.tag == 'code' ? -1 : n;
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

/** An address to put in a link, or nothing if it isn't one to put in a page. */
export function address(href: string) {
  href = href.trim();
  if (!href || /[\0-\x1f]/.test(href)) return;

  const scheme = /^([a-z][a-z\d+.-]*):/i.exec(href)?.[1]?.toLowerCase();
  if (scheme && !['http', 'https', 'mailto', 'tel'].includes(scheme)) return;

  return href.replace(
    /[\s()<>\\]/g,
    (x) => '%' + x.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')
  );
}

function* change(op: Inline, units: Unit[]): Generator<Unit[]> {
  const indexOf = ({ run, offset }: Point) =>
    units.findIndex((x) => x.run == run) + offset;

  if (op.type == 'format') {
    const { tag } = op;
    let [from, to] = [indexOf(op.from), indexOf(op.to)];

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
    const at = indexOf({ run: op.run, offset: 0 });
    const before = units
      .filter((x) => x.run == op.run)
      .map((x) => x.text)
      .join('');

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

  const from = indexOf(op.from);
  const to = indexOf(op.to);

  if (units.slice(from, to).some((x) => !x.text && !x.glue))
    throw new Refused(
      "A component can't be deleted here - delete it in the file."
    );

  yield insert(
    units,
    from,
    to,
    op.text,
    units[from]?.run == op.from.run ? units[from]! : units[from - 1]!
  );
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
  const count = page.runs.length;

  for (const next of change(op, units)) {
    const isEmpty = !next.some((x) => x.text.trim() || (!x.text && !x.glue));
    const wanted = isEmpty
      ? BLANK.split('').map((text): Unit => ({ text, source: text, marks: [] }))
      : op.type == 'text'
        ? next
        : normalize(next);

    const expected = flats.with(index, flatten(wanted)).join('\n');
    const tried = new Set<string>();

    for (const escape of [undefined, SYNTAX, PUNCTUATION]) {
      const spelled =
        source.slice(0, block.start) +
        write(
          wanted.map((x) =>
            x.fresh && escape
              ? { ...x, source: x.text.replace(escape, '\\$&') }
              : x.fresh
                ? { ...x, source: x.text }
                : x
          )
        ) +
        source.slice(block.end);

      if (tried.has(spelled)) continue;
      tried.add(spelled);

      const found = await read(spelled).catch(() => undefined);

      if (
        found?.shape == page.shape &&
        flatsOf(found, spelled).join('\n') == expected &&
        (op.type != 'text' || found.runs.length == count)
      )
        return { source: spelled, page: found, block: index };
    }
  }

  throw new Refused(
    op.type == 'format'
      ? "Markdown can't format exactly this selection."
      : "Markdown can't hold this text here."
  );
}
