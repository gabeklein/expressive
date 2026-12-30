import { createHash } from 'node:crypto';
import type { Root, Text } from 'hast';

/** A run of prose as the page shows it, and where each of its characters starts in the source - then where the last ends. */
export interface Run {
  text: string;
  at: number[];
}

/** Inline formatting around a piece: what the source has before and after it. */
export interface Mark {
  id: number;
  tag: string;
  href?: string;
  open: string;
  close: string;
}

/** Part of a line of prose: a run, or source to keep as it is. */
export interface Piece {
  run?: number;
  source: string;
  marks: Mark[];
  /** Only separates two pieces, as the start of a quoted line does. */
  glue?: boolean;
}

/** Prose that flows together, a paragraph's or a cell's. Its pieces and their marks make up its whole source. */
export interface Block {
  start: number;
  end: number;
  pieces: Piece[];
}

/** An element of a page and its source, down to its blocks. */
export interface Outline {
  name: string;
  start: number;
  end: number;
  /** A component's opening tag. */
  head?: string;
  /** An element's properties, but for its id. */
  properties?: string;
  block?: number;
  children: Outline[];
}

export interface Ranges {
  /** Changes with the file or its source. A run is marked `data-edit="<id>:<run>:<block>"`. */
  id: string;
  runs: Run[];
  blocks: Block[];
  outline: Outline[];
  /** The page without its blocks' content: equal for two sources that differ only there. */
  shape: string;
}

/** What a page being edited gets its components through. */
export const PROVIDER = 'virtual:expressive-edit/components';

export const idOf = (file: string, source: string) =>
  createHash('sha256')
    .update(file)
    .update('\0')
    .update(source)
    .digest('hex')
    .slice(0, 16);

const ESCAPE = /^\\([!-/:-@[-`{-~])/;
const ENTITY = /^&(?:#\d+|#x[\da-f]+|\w+);/i;
const WRAP = /^[^\S\n]*\r?\n(?:[^\S\n]*>)*[^\S\n]*/;

/** Where each character of `text` sits in `source`, which may escape it or indent it as part of a quote or list. */
export function trace(text: string, source: string, offset: number) {
  const at: number[] = [];
  let i = 0;
  let n = 0;

  while (n < text.length) {
    const rest = source.slice(i);
    const wrap = text[n] == '\n' && WRAP.exec(rest);
    const escape = ESCAPE.exec(rest);
    const entity = ENTITY.exec(rest);

    at.push(offset + i);

    if (wrap) i += wrap[0].length;
    else if (escape && escape[1] == text[n]) i += 2;
    else if (text[n] == source[i] && !(entity && text[n + 1] != source[i + 1]))
      i++;
    else if (entity) {
      if (text.codePointAt(n)! > 0xffff) (at.push(offset + i), n++);
      i += entity[0].length;
    } else return;

    n++;
  }

  return i == source.length ? [...at, offset + i] : undefined;
}

function runOf(
  { value, position }: Text,
  source: string,
  inCode: boolean
): Run | undefined {
  const start = position!.start.offset!;
  const end = position!.end.offset!;
  const slice = source.slice(start, end);

  if (inCode) {
    const from = slice.indexOf(value);

    if (from < 0 || !/^`+ ?$/.test(slice.slice(0, from))) return;

    return {
      text: value,
      at: Array.from({ length: value.length + 1 }, (_, i) => start + from + i)
    };
  }

  const alert = /^\[!\w+\][^\S\n]*(?:\r?\n(?:[^\S\n]*>)*[^\S\n]*)?/.exec(slice);

  for (const skip of [0, alert?.[0].length ?? 0]) {
    const at = trace(value, slice.slice(skip), start + skip);

    if (at) return { text: value, at };
  }
}

const MARKS = new Set(['strong', 'em', 'del', 'a', 'code']);
/** Components a comparison puts around the text it found added or removed. */
const CHANGES = new Set(['mdx-ins', 'mdx-del']);
const INLINE = new Set([...MARKS, 'br', 'img', 'sup']);
const FLOWING = new Set(['mdxJsxTextElement', 'mdxTextExpression']);

const spanOf = (node?: any): [number, number] | undefined =>
  node?.position?.start.offset == null
    ? undefined
    : [node.position.start.offset, node.position.end.offset];

const markOf = ({ type, name, tagName }: any): string | undefined =>
  MARKS.has(tagName)
    ? tagName
    : type == 'mdxJsxTextElement' && CHANGES.has(name)
      ? name
      : undefined;

const isInline = (node: any) =>
  !!spanOf(node) &&
  (node.type == 'text' || FLOWING.has(node.type) || INLINE.has(node.tagName));

/** Finds the runs of prose in a page, wrapping each in an element that names it if `mark`. */
export function rehypeRanges({
  nameOf,
  mark,
  done
}: {
  nameOf(path: string): string;
  mark?: boolean;
  done?(found: Ranges): void;
}) {
  return (tree: Root, file: { path: string }) => {
    const source = String(file);
    const id = idOf(nameOf(file.path), source);
    const runs: Run[] = [];
    const blocks: Block[] = [];
    const shape: unknown[] = [];
    let marks = 0;

    function line(
      nodes: any[],
      within: Mark[],
      block: Block,
      start: number,
      end: number
    ): any[] {
      let last = start;

      const glue = (to: number) => {
        if (to > last)
          block.pieces.push({
            source: source.slice(last, to),
            marks: within,
            glue: true
          });
      };
      const out = nodes.map((node) => {
        const span = spanOf(node);
        if (!span) return node;

        glue(span[0]);
        last = span[1];

        const raw = source.slice(...span);

        if (node.type == 'text') {
          const inCode = within.at(-1)?.tag == 'code';
          const run = runOf(node, source, inCode);

          if (!run) {
            block.pieces.push({ source: raw, marks: within });
            return node;
          }

          if (!inCode && run.at[0]! > span[0]) {
            last = span[0];
            glue(run.at[0]!);
            last = span[1];
          }

          block.pieces.push({
            run: runs.length,
            source: source.slice(run.at[0], run.at.at(-1)),
            marks: within
          });
          runs.push(run);

          return mark
            ? {
                type: 'element',
                tagName: 'mdx-text',
                properties: {
                  'data-edit': `${id}:${runs.length - 1}:${blocks.length}`,
                  'data-marks': within.map((x) => x.tag).join(' ') || undefined
                },
                children: [node]
              }
            : node;
        }

        const tag = markOf(node);
        const inner = tag && insideOf(node);

        if (!inner) {
          block.pieces.push({ source: raw, marks: within });
          return node;
        }

        const wrapped: Mark = {
          id: ++marks,
          tag,
          ...(node.tagName == 'a' && {
            href: String(node.properties.href)
          }),
          open: source.slice(span[0], inner[0]),
          close: source.slice(inner[1], span[1])
        };

        return {
          ...node,
          children: line(node.children, [...within, wrapped], block, ...inner)
        };
      });

      glue(end);

      return out;
    }

    function insideOf(node: any): [number, number] | undefined {
      const { children } = node;

      if (!children.length || !children.every(isInline)) return;

      if (node.tagName == 'code') {
        const run = runOf(children[0], source, true);
        return run && [run.at[0]!, run.at.at(-1)!];
      }

      return [spanOf(children[0])![0], spanOf(children.at(-1))![1]];
    }

    function walk(parent: any, outline: Outline[]) {
      const { children } = parent;
      const out: any[] = [];

      for (let i = 0; i < children.length; i++) {
        const node = children[i];

        if (isInline(node)) {
          let end = i + 1;

          for (let next = end; next < children.length; next++)
            if (isInline(children[next])) end = next + 1;
            else if (children[next].type != 'text') break;

          const nodes = children.slice(i, end);
          const [start] = spanOf(node)!;
          const stop = spanOf(nodes.at(-1))![1];
          const block: Block = { start, end: stop, pieces: [] };

          out.push(...line(nodes, [], block, start, stop));
          shape.push(blocks.length);
          outline.push({
            name: 'block',
            start,
            end: stop,
            block: blocks.length,
            children: []
          });
          blocks.push(block);
          i = end - 1;
          continue;
        }

        const span = spanOf(node);

        if (node.type == 'mdxjsEsm' && !span) {
          out.push(node);
          continue;
        }

        const {
          type,
          tagName,
          name,
          value,
          attributes,
          properties: { id: _id, ...properties } = {}
        } = node;

        shape.push([
          type,
          tagName ?? name,
          value,
          properties,
          attributes?.map((x: any) => [x.name, x.value?.value ?? x.value])
        ]);

        const inside: Outline[] = [];

        if (tagName == 'pre') {
          shape.push(span && source.slice(...span));
          out.push(node);
        } else if (node.children) {
          out.push(walk(node, inside));
          shape.push('/');
        } else out.push(node);

        if (span && node.type != 'text')
          outline.push({
            name: tagName ?? name ?? type,
            start: span[0],
            end: span[1],
            head: type.startsWith('mdx')
              ? source.slice(span[0], inside[0]?.start ?? span[1]).trim()
              : undefined,
            properties: JSON.stringify(properties),
            children: inside
          });
      }

      return { ...parent, children: out };
    }

    const outline: Outline[] = [];

    tree.children = walk(tree, outline).children;
    done?.({ id, runs, blocks, outline, shape: JSON.stringify(shape) });
  };
}
