import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { filesOf } from '../../examples/highlight';
import { attribute, type Node } from './size';

const PAGES = fileURLToPath(new URL('../../examples/pages', import.meta.url));

/** Gives `<Playground of="group/page" />` the example's source, a highlighted block per file, named in `files`. */
export function remarkPlayground() {
  return (tree: Node) => {
    for (const node of tree.children ?? []) {
      if (node.name != 'Playground') continue;

      const page = String(attribute(node, 'of'));
      const dir = join(PAGES, page);

      if (!existsSync(join(dir, 'App.tsx')))
        throw new Error(`No example found for <Playground of="${page}" />.`);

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
    }
  };
}
