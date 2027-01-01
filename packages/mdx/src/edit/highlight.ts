import { BLOCK, TAG } from './page';

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type Kind = 'selection' | 'ins' | 'del';

/** Text to draw one shape around, as parts of text nodes in order. */
export interface Highlight {
  kind: Kind;
  parts: [node: Text, from: number, to: number][];
}

const PAD = 2;
const RADIUS = 5;
const PROSE = `:is(${BLOCK}):has(${TAG})`;
/** What a diff marks text with. */
export const DIFF = 'mdx-ins, mdx-del';

const round = (x: number) => Math.round(x * 10) / 10;

/** Boxes on the same line as one, and lines brought together where they meet. */
export function linesOf(boxes: Box[]): Box[][] {
  const lines: Box[] = [];

  for (const { left, top, right, bottom } of boxes) {
    const last = lines.at(-1);
    const isBeside =
      last &&
      Math.min(bottom, last.bottom) - Math.max(top, last.top) >
        Math.min(bottom - top, last.bottom - last.top) / 2;

    if (isBeside)
      Object.assign(last, {
        left: Math.min(last.left, left),
        top: Math.min(last.top, top),
        right: Math.max(last.right, right),
        bottom: Math.max(last.bottom, bottom)
      });
    else lines.push({ left, top, right, bottom });
  }

  const shapes: Box[][] = [];

  for (const line of lines) {
    const last = shapes.at(-1)?.at(-1);
    const isNext =
      last &&
      line.top >= last.top &&
      line.top - last.bottom < line.bottom - line.top;
    const overlap = last
      ? Math.min(last.right, line.right) - Math.max(last.left, line.left)
      : 0;
    const next = { ...line };

    if (isNext && overlap > RADIUS * 2) {
      last.bottom = next.top = (last.bottom + line.top) / 2;
      for (const side of ['left', 'right'] as const)
        if (Math.abs(last[side] - next[side]) < RADIUS)
          last[side] = next[side] =
            side == 'left'
              ? Math.min(last.left, next.left)
              : Math.max(last.right, next.right);
      shapes.at(-1)!.push(next);
    } else shapes.push([next]);
  }

  return shapes;
}

/** An outline around lines of text that touch, its corners rounded inside and out. */
export function outline(lines: Box[]) {
  const right: [number, number][] = [];
  const left: [number, number][] = [];

  lines.forEach((line, i) => {
    const top = i ? line.top : line.top - PAD;
    const bottom = lines[i + 1] ? line.bottom : line.bottom + PAD;

    right.push([line.right + PAD, top], [line.right + PAD, bottom]);
    left.unshift([line.left - PAD, bottom], [line.left - PAD, top]);
  });

  const corners = [...right, ...left].filter(([x, y], i, all) => {
    const [before, after] = [all.at(i - 1)!, all[(i + 1) % all.length]!];
    return !(
      (x == before[0] && x == after[0]) ||
      (y == before[1] && y == after[1])
    );
  });

  return (
    corners
      .map(([x, y], i) => {
        const toward = ([a, b]: [number, number]) => {
          const length = Math.hypot(a - x, b - y);
          const reach = Math.min(RADIUS, length / 2);
          return `${round(x + ((a - x) / length) * reach)} ${round(y + ((b - y) / length) * reach)}`;
        };

        return `${i ? 'L' : 'M'}${toward(corners.at(i - 1)!)}Q${round(x)} ${round(y)} ${toward(corners[(i + 1) % corners.length]!)}`;
      })
      .join('') + 'Z'
  );
}

function textIn(root: Node) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const found: Text[] = [];

  while (walker.nextNode()) found.push(walker.currentNode as Text);

  return found;
}

/** What a range takes in of the page's prose, by block. */
export function selectionIn(range: Range): Highlight[] {
  const {
    commonAncestorContainer: root,
    startContainer,
    startOffset,
    endContainer,
    endOffset
  } = range;
  const blocks = new Map<Element, Highlight>();

  for (const node of root instanceof Text ? [root] : textIn(root)) {
    const block =
      range.intersectsNode(node) && node.parentElement?.closest(PROSE);
    const [from, to] = [
      node == startContainer ? startOffset : 0,
      node == endContainer ? endOffset : node.length
    ];

    if (!block || from >= to) continue;
    if (!blocks.has(block)) blocks.set(block, { kind: 'selection', parts: [] });
    blocks.get(block)!.parts.push([node, from, to]);
  }

  return [...blocks.values()];
}

/** What a diff marked in the page, joined where nothing is between. */
export function changesIn(root: ParentNode): Highlight[] {
  const blocks = new Set(
    [...root.querySelectorAll(DIFF)].map(
      (el) => el.closest(BLOCK) ?? el.parentElement!
    )
  );

  return [...blocks].flatMap((block) => {
    const found: Highlight[] = [];
    let last: Kind | undefined;

    for (const node of textIn(block)) {
      if (
        !node.data.replaceAll('\u200b', '') ||
        (node.parentElement!.closest(BLOCK) ?? block) != block
      )
        continue;

      const kind = node.parentElement!.closest(DIFF)?.localName.slice(4) as
        Kind | undefined;

      if (kind && kind == last)
        found.at(-1)!.parts.push([node, 0, node.length]);
      else if (kind) found.push({ kind, parts: [[node, 0, node.length]] });
      last = kind;
    }

    return found;
  });
}

/** Where text can be seen, if something around it scrolls, and whether it sticks over what does. */
function around(node: Node) {
  let clip: Box | undefined;
  let isStuck = false;

  for (
    let el = node.parentElement;
    el && el != document.body && el != document.documentElement;
    el = el.parentElement
  ) {
    const { overflow, display, position } = getComputedStyle(el);

    if (/sticky|fixed/.test(position)) isStuck = true;
    if (
      !clip &&
      /auto|scroll|hidden|clip/.test(overflow) &&
      !/^(inline|contents)$/.test(display)
    )
      clip = el.getBoundingClientRect();
  }

  return { clip, isStuck };
}

/** Draws highlights over the page's text, as the browser's own can't be shaped. */
export class Highlighter {
  /** Under what sticks to the page, and over it. */
  private layers = ['', 'stuck'].map((name) => {
    const layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

    layer.setAttribute('data-mdx-highlights', name);
    layer.setAttribute('aria-hidden', 'true');

    return document.body.appendChild(layer);
  });
  private drawn = ['', ''];
  private frame = 0;

  constructor(private find: () => Highlight[]) {}

  /** Draws before the next paint. */
  draw = () => {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.paint();
    });
  };

  /** Draws again what doesn't scroll with the page. */
  scroll = (event: Event) => {
    if (event.target != document || this.drawn[1]) this.draw();
  };

  remove() {
    cancelAnimationFrame(this.frame);
    for (const layer of this.layers) layer.remove();
  }

  private paint() {
    const highlights = this.find();
    const { left, top } = highlights.length
      ? this.layers[0]!.getBoundingClientRect()
      : { left: 0, top: 0 };
    const range = document.createRange();
    const paths = ['', ''];

    for (const { kind, parts } of highlights) {
      const { clip, isStuck } = around(parts[0]![0]);
      const boxes = parts.flatMap(([node, from, to]) => {
        range.setStart(node, Math.min(from, node.length));
        range.setEnd(node, Math.min(to, node.length));

        return [...range.getClientRects()].flatMap((box) => {
          const seen = {
            left: Math.max(box.left, clip?.left ?? -Infinity) - left,
            top: Math.max(box.top, clip?.top ?? -Infinity) - top,
            right: Math.min(box.right, clip?.right ?? Infinity) - left,
            bottom: Math.min(box.bottom, clip?.bottom ?? Infinity) - top
          };

          return seen.right - seen.left > 0.5 && seen.bottom > seen.top
            ? [seen]
            : [];
        });
      });

      paths[Number(isStuck)] += linesOf(boxes)
        .map((lines) => `<path data-kind="${kind}" d="${outline(lines)}"/>`)
        .join('');
    }

    paths.forEach((path, i) => {
      if (path != this.drawn[i])
        this.layers[i]!.innerHTML = this.drawn[i] = path;
    });
  }
}
