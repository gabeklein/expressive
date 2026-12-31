import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPORT = fileURLToPath(
  new URL('../../size-report.json', import.meta.url)
);

export interface Node {
  type: string;
  name?: string;
  value?: string;
  lang?: string;
  attributes?: { type: string; name: string; value: unknown }[];
  children?: Node[];
}

export function readSizes(): Record<string, number> | null {
  try {
    return JSON.parse(readFileSync(REPORT, 'utf8'));
  } catch {
    return null;
  }
}

export const attribute = (node: Node, name: string) =>
  node.attributes?.find((a) => a.name === name)?.value;

/** Fills `<Size of="shape" />`, less a `minus` shape, from the build's size report - `? kB` without one. */
export function remarkSize() {
  return (tree: Node) => {
    const sizes = readSizes();

    const bytes = (shape: unknown) => {
      if (!sizes) return;
      if (typeof shape != 'string' || !(shape in sizes))
        throw new Error(`No import shape "${shape}" in size-report.json.`);

      return sizes[shape];
    };

    const text = (node: Node) => {
      const total = bytes(attribute(node, 'of'));
      const minus = attribute(node, 'minus');
      const less = minus === undefined ? 0 : bytes(minus);

      return total === undefined || less === undefined
        ? '? kB'
        : `~${((total - less) / 1024).toFixed(1)} kB`;
    };

    const walk = (node: Node) => {
      node.children?.forEach((child, index) => {
        if (child.type.startsWith('mdxJsx') && child.name === 'Size')
          node.children![index] = { type: 'text', value: text(child) };
        else walk(child);
      });
    };

    walk(tree);
  };
}
