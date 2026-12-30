import {
  flatsOf,
  flatten,
  normalize,
  unitsOf,
  write,
  type Unit
} from './markdown';
import type { Mark, Outline, Ranges } from './ranges';

export interface Side {
  source: string;
  page: Ranges;
}

interface Splice {
  start: number;
  end: number;
  text: string;
}

interface Token {
  key: string;
  units: Unit[];
}

type Kind = 'ins' | 'del';
type Read = (source: string) => Promise<Ranges | undefined>;
type Pair<T> = [from: T | undefined, to: T | undefined];

const SIMILAR = 0.4;
const MARKER = /^\d+[.)]/;
/** A cell or an item with nothing in it. */
const EMPTY = /^(\||[-*+]|\d+[.)])?\s*\|?$/;
const LISTS = /^(ul|ol|tbody)$/;
/** Ends a line that is all added or removed, which MDX would otherwise take out of its paragraph. */
const ANCHOR: Unit = { text: '\u200b', source: '\u200b', marks: [] };

const slice = ({ source }: Side, { start, end }: Outline) =>
  source.slice(start, end);
const words = (text: string) => text.match(/[\p{L}\p{N}_]+/gu) ?? [];
const longest = (text: string, of: RegExp) =>
  Math.max(0, ...(text.match(of) ?? []).map((x) => x.length));

function similarity(a: string[], b: string[]) {
  const left = new Map<string, number>();
  let shared = 0;

  for (const word of a) left.set(word, (left.get(word) ?? 0) + 1);
  for (const word of b) {
    const count = left.get(word);
    if (count) (shared++, left.set(word, count - 1));
  }

  return (2 * shared) / Math.max(1, a.length + b.length);
}

/** Pairs items in order, for the highest total score; 0 is no match, and 1 the same. */
function align<T>(
  from: T[],
  to: T[],
  score: (a: T, b: T) => number
): Pair<T>[] {
  const isSame = (a?: T, b?: T) => !!a && !!b && score(a, b) == 1;
  let head = 0;
  let tail = 0;

  while (isSame(from[head], to[head])) head++;
  while (
    tail < Math.min(from.length, to.length) - head &&
    isSame(from.at(-1 - tail), to.at(-1 - tail))
  )
    tail++;

  const a = from.slice(head, from.length - tail);
  const b = to.slice(head, to.length - tail);
  const scores = a.map((x) => b.map((y) => score(x, y)));
  const best = Array.from(
    { length: a.length + 1 },
    () => new Float64Array(b.length + 1)
  );
  const paired = (i: number, j: number) =>
    scores[i]![j] ? scores[i]![j]! + best[i + 1]![j + 1]! : 0;

  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, paired(i, j));

  const middle: Pair<T>[] = [];
  let [i, j] = [0, 0];

  while (i < a.length && j < b.length)
    if (paired(i, j) && best[i]![j] == paired(i, j))
      middle.push([a[i++], b[j++]]);
    else if (best[i + 1]![j]! >= best[i]![j + 1]!)
      middle.push([a[i++], undefined]);
    else middle.push([undefined, b[j++]]);

  return [
    ...from.slice(0, head).map((x, n): Pair<T> => [x, to[n]]),
    ...middle,
    ...a.slice(i).map((x): Pair<T> => [x, undefined]),
    ...b.slice(j).map((x): Pair<T> => [undefined, x]),
    ...from
      .slice(from.length - tail)
      .map((x, n): Pair<T> => [x, to[to.length - tail + n]])
  ];
}

const marked = (units: Unit[], kind: Kind) => {
  const mark: Mark = {
    id: -1,
    tag: `mdx-${kind}`,
    open: `<mdx-${kind}>`,
    close: `</mdx-${kind}>`
  };

  return units.map((x) => (x.glue ? x : { ...x, marks: [mark, ...x.marks] }));
};

/** What was removed. What can't be shown as it was, as a component may be gone, is shown as its source. */
function removed(units: Unit[]): Unit[] {
  return units.flatMap((unit): Unit[] => {
    const { text, source, marks, glue } = unit;

    if (glue) return [];
    if (text)
      return [text == '\n' ? { ...unit, source: ' ', text: ' ' } : unit];

    const ticks = '`'.repeat(1 + longest(source, /`+/g));
    const code: Mark = { id: -1, tag: 'code', open: ticks, close: ticks };

    return source
      .replace(/\s+/g, ' ')
      .split('')
      .map((char) => ({
        text: char,
        source: char,
        marks: [...marks, code]
      }));
  });
}

/** What a unit is part of that can't be changed in part: code, and an address. */
const wholeOf = ({ marks }: Unit) =>
  marks.find(
    (x) => x.tag == 'code' || (x.tag == 'a' && !x.open.startsWith('['))
  );

function kindOf({ text }: Unit) {
  if (!text) return 'kept';
  if (/\s/.test(text)) return 'space';
  return /[\p{L}\p{N}_\ud800-\udfff]/u.test(text) ? 'word' : 'other';
}

const looksOf = (unit: Unit) => flatten([{ ...unit, text: 'x' }]);

function goesOn(last: Unit, unit: Unit) {
  if (wholeOf(unit) || wholeOf(last)) return wholeOf(unit) == wholeOf(last);

  return (
    /space|word/.test(kindOf(unit)) &&
    kindOf(unit) == kindOf(last) &&
    looksOf(unit) == looksOf(last)
  );
}

/** Words, spaces, and what can't be split. */
function tokens(units: Unit[]): Token[] {
  const out: Unit[][] = [];

  for (const unit of units) {
    const last = out.at(-1)?.at(-1);

    if (last && !last.glue && !unit.glue && goesOn(last, unit))
      out.at(-1)!.push(unit);
    else out.push([unit]);
  }

  return out.map((units) => ({
    units,
    key: flatten(units.map((x) => (x.text == '\n' ? { ...x, text: ' ' } : x)))
  }));
}

const isBlank = ({ units }: Token) =>
  units.every((x) => x.text && !x.text.trim());

/** One paragraph's text from two, with what differs marked. */
function compare(before: Unit[], after: Unit[]): Unit[] {
  const a = tokens(before.filter((x) => !x.glue));
  const b = tokens(after);
  let pairs = align(a, b, (x, y) => Number(x.key == y.key));

  const kept = pairs.filter(([x, y]) => x && y && !isBlank(y)).length;
  const most = Math.max(
    ...[a, b].map((x) => x.filter((y) => !isBlank(y)).length)
  );

  if (kept < most / 4)
    pairs = [
      ...a.map((x): Pair<Token> => [x, undefined]),
      ...b.map((x): Pair<Token> => [undefined, x])
    ];

  const out: Unit[] = [];
  let gone: Unit[] = [];
  let added: Unit[] = [];

  /** Puts what was removed first, inside formatting it shares with what is beside it. */
  function flush(next?: Unit) {
    const beside = [out.at(-1), added[0], next].flatMap((x) => x?.marks ?? []);
    const shared = (mark: Mark) =>
      beside.find(
        (x) => x.tag != 'code' && x.tag == mark.tag && x.href == mark.href
      ) ?? mark;

    out.push(
      ...marked(
        gone.map((x) => ({ ...x, marks: x.marks.map(shared) })),
        'del'
      ),
      ...marked(added, 'ins')
    );
    gone = [];
    added = [];
  }

  pairs.forEach(([x, y], i) => {
    const next = pairs[i + 1];
    const isBetween =
      (gone.length || added.length) && next && !(next[0] && next[1]);

    if (x && y && !(isBetween && isBlank(y))) {
      flush(y.units[0]);
      out.push(...y.units);
    } else {
      gone.push(...removed(x?.units ?? []));
      added.push(...(y?.units ?? []));
    }
  });
  flush();

  return normalize([...out, ANCHOR]);
}

function apply(source: string, splices: Splice[]) {
  let out = '';
  let last = 0;

  for (const { start, end, text } of splices) {
    out += source.slice(last, start) + text;
    last = end;
  }

  return out + source.slice(last);
}

class Diff {
  count = 0;

  constructor(
    readonly before: Side,
    readonly after: Side,
    readonly read: Read
  ) {}

  private units({ page, source }: Side, { block }: Outline) {
    return unitsOf(page.blocks[block!]!, page.runs, source);
  }

  private isSame(a: Outline, b: Outline) {
    return slice(this.before, a) == slice(this.after, b);
  }

  /** Marks all the text of an element. */
  private mark(side: Side, node: Outline, kind: Kind): string {
    if (node.block != undefined) {
      const units = this.units(side, node);
      const shown = kind == 'del' ? removed(units) : units;

      return write(normalize([...marked(shown, kind), ANCHOR]));
    }

    return apply(
      slice(side, node),
      node.children.map((x) => ({
        start: x.start - node.start,
        end: x.end - node.start,
        text: this.mark(side, x, kind)
      }))
    );
  }

  /** Whether something removed runs code, which may be gone. */
  private isLive(node: Outline): boolean {
    return (
      node.head != undefined ||
      (node.block != undefined &&
        this.units(this.before, node).some(
          (x) => !x.text && !x.glue && /^[<{]/.test(x.source)
        )) ||
      node.children.some((x) => this.isLive(x))
    );
  }

  /** Whether all there is in an element is text, or elements of it. */
  private isProse(node: Outline): boolean {
    const { block, head, children } = node;
    const isEmpty = EMPTY.test(slice(this.before, node));

    if (block != undefined || isEmpty) return true;

    return (
      head == undefined &&
      children.length > 0 &&
      children.every((x) => this.isProse(x))
    );
  }

  /** An element by itself, as one that is all added or removed. */
  private whole(side: Side, node: Outline, kind: Kind) {
    let source = slice(side, node);

    if (kind == 'del' && this.isLive(node)) {
      const fence = '`'.repeat(1 + Math.max(2, longest(source, /`+/g)));
      source = `${fence}mdx\n${source}\n${fence}`;
    }

    return `<div data-mdx-change="${kind}">\n\n${source}\n\n</div>`;
  }

  private pairs(before: Outline[], after: Outline[]) {
    const read = (side: Side, all: Outline[]) =>
      new Map(
        all.map((x) => {
          const text = slice(side, x);
          return [x, words(x.name == 'li' ? text.replace(MARKER, '') : text)];
        })
      );
    const [from, to] = [read(this.before, before), read(this.after, after)];

    return align(before, after, (a, b) => {
      if (a.name != b.name) return 0;
      if (this.isSame(a, b)) return 1;

      const score = similarity(from.get(a)!, to.get(b)!);
      return score > SIMILAR ? score * 0.99 : 0;
    });
  }

  async page(): Promise<Splice[]> {
    const { before, after } = this;
    const pairs = this.pairs(before.page.outline, after.page.outline);
    const out: Splice[] = [];
    let last: number | undefined;

    for (const [i, [a, b]] of pairs.entries()) {
      if (a && b) {
        const { count } = this;
        const inside = await this.element(a, b);

        if (inside) out.push(...inside);
        else {
          const text = [
            this.whole(before, a, 'del'),
            this.whole(after, b, 'ins')
          ].join('\n\n');

          this.count = count + 1;
          out.push({ start: b.start, end: b.end, text });
        }
      } else {
        this.count++;

        if (b)
          out.push({
            start: b.start,
            end: b.end,
            text: this.whole(after, b, 'ins')
          });
        else {
          const next = pairs.slice(i).find(([, x]) => x)?.[1];
          const at = last ?? next?.start ?? after.source.length;

          out.push({
            start: at,
            end: at,
            text: `\n\n${this.whole(before, a!, 'del')}\n\n`
          });
        }
      }

      last = b?.end ?? last;
    }

    return out;
  }

  /** What to change in an element for it to show both, unless it can't. */
  private async element(a: Outline, b: Outline): Promise<Splice[] | undefined> {
    if (this.isSame(a, b)) return [];
    if (a.head != b.head || a.properties != b.properties) return;
    if (a.block != undefined) return this.block(a, b);
    if (!a.children.length || !b.children.length) return;
    if (LISTS.test(a.name)) return this.list(a, b);
    if (
      a.children.length != b.children.length ||
      this.checked(this.before, a) != this.checked(this.after, b)
    )
      return;

    const out: Splice[] = [];

    for (const [i, x] of a.children.entries()) {
      const y = b.children[i]!;
      const inside = x.name == y.name && (await this.element(x, y));

      if (!inside) return;
      out.push(...inside);
    }

    return out;
  }

  private checked(side: Side, node: Outline) {
    return /^\S+\s+\[([ xX])\]/.exec(slice(side, node))?.[1]!.toLowerCase();
  }

  private async list(a: Outline, b: Outline): Promise<Splice[] | undefined> {
    const { before, after } = this;
    const pairs = this.pairs(a.children, b.children);
    const indent = this.indent(after, b.children[0]!);
    const out: Splice[] = [];
    let last: number | undefined;

    for (const [i, [x, y]] of pairs.entries()) {
      const { count } = this;
      const inside = x && y && (await this.element(x, y));

      if (inside) out.push(...inside);
      else {
        this.count = count + 1;

        if (x) {
          if (
            indent == undefined ||
            this.indent(before, x) != indent ||
            !this.isProse(x)
          )
            return;

          const text = this.mark(before, x, 'del');
          const next = pairs.slice(i).find(([, z]) => z)?.[1];
          const at = last ?? next!.start;

          out.push({
            start: at,
            end: at,
            text: last ? `\n${indent}${text}` : `${text}\n${indent}`
          });
        }

        if (y)
          out.push({
            start: y.start,
            end: y.end,
            text: this.mark(after, y, 'ins')
          });
      }

      last = y?.end ?? last;
    }

    return out;
  }

  /** What an item's line starts with, if only space. */
  private indent({ source }: Side, { start }: Outline) {
    const before = source.slice(source.lastIndexOf('\n', start - 1) + 1, start);
    return before.trim() ? undefined : before;
  }

  private async block(a: Outline, b: Outline): Promise<Splice[] | undefined> {
    const { page, source } = this.after;
    const units = compare(
      this.units(this.before, a),
      this.units(this.after, b)
    );
    const text = write(units);
    const spelled = source.slice(0, b.start) + text + source.slice(b.end);
    const found = await this.read(spelled).catch(() => undefined);
    const expected = flatsOf(page, source).with(b.block!, flatten(units));

    if (
      found?.shape != page.shape ||
      flatsOf(found, spelled).join('\n') != expected.join('\n')
    )
      return;

    this.count++;
    return [{ start: b.start, end: b.end, text }];
  }
}

/** One page showing two: what only the first has is marked as removed, and what only the second has as added. */
export async function diff(before: Side, after: Side, read: Read) {
  const changes = new Diff(before, after, read);
  const source = apply(after.source, await changes.page());

  return { source, count: changes.count, page: await read(source) };
}
