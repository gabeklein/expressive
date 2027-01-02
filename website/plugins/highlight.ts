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

const KEY = 45;
const BEAT = 450;

/** One line's markup, without the element around it. */
const inline = async (code: string, lang: string) =>
  (await highlight(code, `line.${lang}`))
    .replace(/^<span class="line">/, '')
    .replace(/<\/span>$/, '');

const json = (line: string) => {
  try {
    return typeof JSON.parse(line) == 'object';
  } catch {
    return false;
  }
};

const escaped = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/**
 * A session to play: optionally a file, named on the first line and ended by `---`, then a terminal's lines.
 * `$ ` starts a command, and `@edit` is when the file's `was` gives way to its `now`.
 */
async function session(source: string) {
  const [head, tail] = source.split(/\n---\n/);
  const lines = (tail ?? head).split('\n');
  let file: { name: string; html: string } | undefined;
  let at = BEAT;
  let edit = 0;
  let html = '';

  const { code, decorations } = marked(
    tail ? head.slice(head.indexOf('\n') + 1) : ''
  );
  const typed = ({ start, end }: DecorationItem) =>
    Number(end) - Number(start);
  const now = decorations.find((x) => x.properties!['data-mark'] == 'now');

  for (const line of lines) {
    if (line == '@edit') {
      edit = at + BEAT;
      at = edit + 400 + (now ? typed(now) * KEY * 2 : 0) + BEAT * 2;
      continue;
    }

    const command = line.startsWith('$ ') && line.slice(2);
    const begin = at;

    if (command) {
      const time = command.length * KEY;

      html +=
        `<span data-line style="--at:${begin}ms"><b>$ </b>` +
        `<span data-typed style="--at:${begin + BEAT}ms;--for:${time}ms;--n:${command.length}">` +
        `${await inline(command, 'sh')}</span></span>\n`;
      at += BEAT * 2 + time;
      continue;
    }

    html += `<span data-line style="--at:${begin}ms">${
      json(line) ? await inline(line, 'json') : escaped(line)
    }</span>\n`;
    at += line ? 120 : BEAT;
  }

  if (tail) {
    const name = head.slice(0, head.indexOf('\n'));

    file = {
      name,
      html: await highlight(
        code,
        name,
        decorations.map((item) => {
          const is = item.properties!['data-mark'] as string;
          const length = typed(item);
          const wait = is == 'now' ? edit + 400 : edit;
          const time = is == 'now' ? length * KEY * 2 : 300;

          return {
            ...item,
            tagName: is == 'now' ? 'ins' : 'del',
            properties: {
              style: `--at:${wait}ms;--for:${time}ms;--n:${length}`
            }
          };
        })
      )
    };
  }

  return { file, html: html.trimEnd(), length: at };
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
 * `?play` is a session to play in a terminal, `{ file, html, length }`.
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

      if (query == 'play') {
        this.addWatchFile(file);
        return `export default ${JSON.stringify(
          await session(readFileSync(file, 'utf8').trimEnd())
        )}`;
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
