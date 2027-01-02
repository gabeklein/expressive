import { readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { codeToHtml, type DecorationItem } from 'shiki';
import type { Plugin } from 'vite';

const MARK = /\/\*(?:<([\w-]+)>|<\/>)\*\//g;

/** Highlighted markup of a file's lines, colored for either scheme. */
async function highlight(
  code: string,
  file: string,
  decorations: DecorationItem[] = []
) {
  const html = await codeToHtml(code, {
    lang: extname(file).slice(1),
    themes: { light: 'github-light', dark: 'github-dark' },
    defaultColor: 'light-dark()',
    decorations
  });

  return html
    .slice(html.indexOf('<code>') + 6, html.lastIndexOf('</code>'))
    .replace(/;--shiki-[\w-]+:[^;"]+/g, '');
}

/** Takes `/*<name>*\/` and `/*</>*\/` out of a source, for what they surround to be found by name. */
function marked(source: string) {
  const decorations: DecorationItem[] = [];
  const open: { name: string; start: number }[] = [];
  let code = '';
  let from = 0;

  for (const mark of source.matchAll(MARK)) {
    code += source.slice(from, mark.index);
    from = mark.index + mark[0].length;

    if (mark[1]) {
      open.push({ name: mark[1], start: code.length });
      continue;
    }

    const last = open.pop();

    if (!last) throw new Error('A snippet closes a mark it never opened.');

    const { name, start } = last;

    decorations.push({
      start,
      end: code.length,
      alwaysWrap: true,
      properties: { 'data-mark': name }
    });
  }

  return { code: code + source.slice(from), decorations };
}

const rank = (name: string) =>
  name == 'App.tsx' ? 0 : name.endsWith('.css') ? 2 : 1;

/** An example's files, `App.tsx` first. Leaves out `Page.tsx`, its introduction, which the frame shows. */
export const filesOf = (dir: string) =>
  readdirSync(dir)
    .filter(
      (name) =>
        /\.(tsx?|css)$/.test(name) &&
        !name.includes('.spec.') &&
        name != 'Page.tsx'
    )
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));

/**
 * Highlights at build, so no highlighter ships.
 *
 * `?snippet` is one file, `{ html, tokens }`. `?example` is each file beside an example's `App.tsx`, markup by name.
 * `?intro` is an example's `Page.tsx` without the example, to put its text in the page.
 */
export function highlighted(): Plugin {
  return {
    name: 'site:highlight',
    enforce: 'pre',
    async load(id) {
      const [file, query] = id.split('?');

      if (query == 'snippet') {
        const source = readFileSync(file, 'utf8').trimEnd();
        const { code, decorations } = marked(source);
        const html = await highlight(code, file, decorations);
        const tokens = Math.round(code.length / 4);

        this.addWatchFile(file);
        return `export default ${JSON.stringify({ html, tokens })}`;
      }

      if (query == 'intro') {
        this.addWatchFile(file);
        return readFileSync(file, 'utf8').replace(
          /^import App from '\.\/App';$/m,
          'const App = () => null;'
        );
      }

      if (query == 'example') {
        const files: Record<string, string> = {};

        for (const name of filesOf(dirname(file))) {
          const path = join(dirname(file), name);

          this.addWatchFile(path);
          files[name] = await highlight(
            readFileSync(path, 'utf8').trimEnd(),
            name
          );
        }

        return `export default ${JSON.stringify(files)}`;
      }
    }
  };
}
