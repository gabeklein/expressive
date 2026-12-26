import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { attribute, type Node } from './size';

const PAGES = fileURLToPath(new URL('../examples/pages', import.meta.url));
const rank = (name: string) =>
  name == 'App.tsx' ? 0 : name.endsWith('.css') ? 2 : 1;

/** Gives `<Playground of="group/page" />` the example's source, a highlighted block per file, named in `files`. */
export function remarkPlayground() {
  return (tree: Node) => {
    for (const node of tree.children ?? []) {
      if (node.name != 'Playground') continue;

      const page = String(attribute(node, 'of'));
      const dir = join(PAGES, page);

      if (!existsSync(join(dir, 'App.tsx')))
        throw new Error(`No example found for <Playground of="${page}" />.`);

      const files = readdirSync(dir)
        .filter(
          (name) => /\.(tsx?|css)$/.test(name) && !name.includes('.spec.')
        )
        .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));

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
    }
  };
}
