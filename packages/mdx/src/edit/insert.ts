import { BLANK } from './blank';
import { blank, flatsOf, flatten, Refused, type Op } from './markdown';
import type { Restructured } from './paragraphs';
import type { Outline, Ranges } from './ranges';

type Insert = Extract<Op, { type: 'insert' }>;

/** What goes in a page for each kind of block, in more than one spelling where one beside it could take it in. */
const TEXTS = {
  p: [BLANK],
  h2: [`## ${BLANK}`],
  h3: [`### ${BLANK}`],
  ul: ['-', '*', '+'].map((x) => `${x} ${BLANK}`),
  ol: ['.', ')'].map((x) => `1${x} ${BLANK}`),
  quote: [`> ${BLANK}`],
  note: ['> [!NOTE]\n> Worth knowing.'],
  table: [
    '| Name | Description |\n| --- | --- |\n| First | What it is |\n| Second | What it is |'
  ],
  hr: [`---\n\n${BLANK}`],
  steps: [
    '<Steps>\n\n### First step\n\nWhat to do.\n\n### Second step\n\nWhat to do next.\n\n</Steps>'
  ]
};

export type Kind = keyof typeof TEXTS | 'code';

const NOWHERE = "A block can't go here.";
const EMPTY = flatten(blank());
/** Components that hold only their own kind. */
const FILLED = new Set(['Cards', 'Tabs']);

function textsOf({ kind, text = '', lang = '' }: Insert) {
  if (kind != 'code') return TEXTS[kind];

  if (!/^[\w+#.-]*$/.test(lang))
    throw new Refused("That isn't the name of a language.");

  const ticks = text.match(/`{3,}/g) ?? [];
  const fence = '`'.repeat(Math.max(3, ...ticks.map((x) => x.length + 1)));
  const code = text.replace(/\r/g, '').trimEnd();

  return [`${fence}${lang}\n${code}\n${fence}\n\n${BLANK}`];
}

/** What a page's elements say, wherever they are in the source: those it has in a range of it, or the rest. */
function treeOf(
  { outline }: Ranges,
  source: string,
  flats: string[],
  [from, to]: [number, number],
  isInside: boolean
) {
  const walk = (nodes: Outline[]): unknown[] =>
    nodes.flatMap((node) => {
      if (node.start >= from && node.end <= to) return [];
      return [show(node, walk)];
    });
  const show = (node: Outline, inside: (nodes: Outline[]) => unknown[]) =>
    node.block != undefined
      ? flats[node.block]
      : [
          node.name,
          node.head,
          node.properties,
          node.children.length
            ? inside(node.children)
            : source
                .slice(node.start, node.end)
                .replace(/\r/g, '')
                .replace(/^[ \t]+/gm, '')
        ];
  const all = (nodes: Outline[]): unknown[] => nodes.map((x) => show(x, all));
  const within = (nodes: Outline[]): Outline[] =>
    nodes.flatMap((x) =>
      x.start >= from && x.end <= to ? [x] : within(x.children)
    );

  return JSON.stringify(isInside ? all(within(outline)) : walk(outline));
}

function pathTo(block: number, nodes: Outline[]): Outline[] | undefined {
  for (const node of nodes) {
    if (node.block == block) return [node];
    const inside = pathTo(block, node.children);
    if (inside) return [node, ...inside];
  }
}

const holds = (parent?: Outline) =>
  !parent || (parent.head != undefined && !FILLED.has(parent.name));

/** Where a new block goes in the source, and how far it is indented. */
interface Slot {
  from: number;
  to: number;
  indent: string;
}

function* places(op: Insert, page: Ranges, source: string): Generator<Slot> {
  if (op.after == undefined) {
    const end = source.trimEnd().length;
    yield { from: end, to: end, indent: '' };
    return;
  }

  const path = pathTo(op.after, page.outline);
  if (!path) throw new Refused(NOWHERE);

  const isEmpty = flatsOf(page, source)[op.after] == EMPTY;

  for (let i = path.length - 2; i >= 0; i--) {
    const { start, end, children } = path[i]!;
    const line = source.lastIndexOf('\n', start - 1) + 1;
    const indent = source.slice(line, start);

    if (
      !holds(path[i - 1]) ||
      indent.trim() ||
      !/^[ \t]*(\r?\n|$)/.test(source.slice(end))
    )
      continue;

    const isReplaced = isEmpty && children[0] == path.at(-1);

    yield { from: isReplaced ? start : end, to: end, indent };
  }
}

/** Adds a block after another, in place of an empty paragraph, or at the end - reading the page again to be sure nothing else changed. */
export async function insert(
  op: Insert,
  page: Ranges,
  source: string,
  read: (source: string) => Promise<Ranges | undefined>
): Promise<Restructured> {
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const flats = flatsOf(page, source);

  for (const { from, to, indent } of places(op, page, source))
    for (const text of textsOf(op)) {
      const isFirst = !source.slice(0, from).trim();
      const rest = source.slice(to);
      const head =
        source.slice(0, from) +
        (from < to || isFirst ? '' : eol + eol + indent) +
        text.replace(/\n(?!\n)/g, `\n${indent}`).replaceAll('\n', eol);
      const isApart = /^\s*$|^[ \t]*\r?\n[ \t]*\r?\n/.test(rest);
      const spelled = head + (isApart ? '' : eol) + rest;
      const [added, found] = await Promise.all(
        [text, spelled].map((x) => read(x).catch(() => undefined))
      );

      if (!added || !found) continue;

      const shown = flatsOf(found, spelled);
      const range: [number, number] = [from, head.length];
      const isRight =
        treeOf(found, spelled, shown, range, false) ==
          treeOf(page, source, flats, [from, to], false) &&
        treeOf(found, spelled, shown, range, true) ==
          treeOf(added, text, flatsOf(added, text), [0, text.length], true);

      if (!isRight) continue;

      const at = page.blocks.filter((x) => x.start < from).length;
      const gone = from < to ? 1 : 0;
      const by = added.blocks.length - gone;
      const first = added.runs[0]!.text;

      return {
        source: spelled,
        page: found,
        block: at,
        caret: { block: at, offset: 0, to: first == BLANK ? 0 : first.length },
        blocks: page.blocks.flatMap((_, i): [number, number][] =>
          i < at ? [[i, i]] : i < at + gone ? [] : [[i, i + by]]
        )
      };
    }

  throw new Refused(NOWHERE);
}
