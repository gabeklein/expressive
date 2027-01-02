import { globSync, readFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { filesOf } from './highlight';
import { attribute, type Node } from './size';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Gives `<Playground of="group/page" />` the example's source, a highlighted block per file, named in `files`. */
export function remarkPlayground() {
  return (tree: Node) => {
    for (const node of tree.children ?? []) {
      if (node.name != 'Playground') continue;

      const page = String(attribute(node, 'of'));
      const [app] = globSync(
        `{examples/pages,packages/*/examples}/${page}/App.tsx`,
        { cwd: ROOT }
      );

      if (!app)
        throw new Error(`No example found for <Playground of="${page}" />.`);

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
    }
  };
}
