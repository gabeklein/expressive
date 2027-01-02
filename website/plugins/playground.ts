import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { filesOf } from './highlight';
import { attribute, type Node } from './size';

const MARKS: Record<string, string> = { em: 'emphasis', strong: 'strong' };

/** The text of an example's `Page.tsx`, as if written in the page - empty for a featured app. */
function introduction(dir: string): Node[] {
  const file = join(dir, 'Page.tsx');

  if (!existsSync(file)) return [];

  const plain = (source: string) =>
    source
      .replace(/\s+/g, ' ')
      .replace(/\{'((?:[^'\\]|\\.)*)'\}/g, '$1');

  return [...readFileSync(file, 'utf8').matchAll(/<p>(.*?)<\/p>/gs)].map(
    ([, text]) => ({
      type: 'paragraph',
      children: text
        .trim()
        .split(/(<(?:code|em|strong)>.*?<\/(?:code|em|strong)>)/s)
        .filter(Boolean)
        .map((part): Node => {
          const [, tag, inner] = part.match(/^<(\w+)>(.*)<\/\1>$/s) ?? [];

          if (!tag) return { type: 'text', value: plain(part) };
          if (tag == 'code') return { type: 'inlineCode', value: plain(inner) };

          return {
            type: MARKS[tag],
            children: [{ type: 'text', value: plain(inner) }]
          };
        })
    })
  );
}

const words = ({ value, children = [] }: Node): string =>
  value ?? children.map(words).join('');

/** What search engines show for an example: how its introduction begins, or its title. */
function description(tree: Node, [first]: Node[]): Node {
  const title = tree.children
    ?.find(({ type }) => type == 'yaml')
    ?.value?.match(/^title: *(.+)$/m)?.[1];

  return {
    type: 'mdxJsxFlowElement',
    name: 'meta',
    attributes: Object.entries({
      name: 'description',
      content: first
        ? words(first).replace(/\s+/g, ' ')
        : `${title} built with Expressive, its full source beside the running program.`
    }).map(([name, value]) => ({ type: 'mdxJsxAttribute', name, value })),
    children: []
  };
}

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/**
 * Gives `<Playground of="group/page" />` the example's source, a highlighted block per file, named in `files`.
 *
 * `<Example of="group/page" />` is one below its introduction.
 */
export function remarkPlayground() {
  return (tree: Node) => {
    for (const node of [...(tree.children ?? [])]) {
      const whole = node.name == 'Example';

      if (!whole && node.name != 'Playground') continue;

      const page = String(attribute(node, 'of'));
      const [app] = globSync(
        `{examples/pages,packages/*/examples}/${page}/App.tsx`,
        { cwd: ROOT }
      );

      if (!app)
        throw new Error(`No example found for <${node.name} of="${page}" />.`);

      const dir = join(ROOT, dirname(app));
      const files = filesOf(dir);

      node.attributes!.push({
        type: 'mdxJsxAttribute',
        name: 'files',
        value: files.join()
      });
      node.children = files.map((name) => ({
        type: 'code',
        lang: extname(name).slice(1),
        value: readFileSync(join(dir, name), 'utf8').trimEnd()
      }));

      if (!whole) continue;

      const lines = node.children.map(({ value }) => value!.split('\n').length);

      node.attributes!.push({
        type: 'mdxJsxAttribute',
        name: 'lines',
        value: String(Math.max(...lines))
      });

      node.name = 'Playground';
      node.attributes!.push({
        type: 'mdxJsxAttribute',
        name: 'quiet',
        value: 'all'
      });

      const intro = introduction(dir);

      tree.children!.splice(
        tree.children!.indexOf(node),
        0,
        description(tree, intro),
        ...intro
      );
    }
  };
}
