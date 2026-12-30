import { parts } from './lower';
import { declarations, type Element, type Style, write } from './markup';

const ROOT = /^:where\(:root\)\{([\s\S]*?)\}$/gm;
const RULE = /^\/\*[^*]*\*\/((?:@[^{]*\{)*)([^{]*)\{([\s\S]*?)\}+$/gm;

interface Rule {
  at: string;
  selector: string;
  own: string;
  style: Style;
}

/** The rules a render emitted: variable defaults, and those that are not inlined. */
export function sheetOf(css: string) {
  const vars: Style = new Map();
  const plain = new Set<string>();
  const names = new Set<string>();
  const rules: Rule[] = [];

  for (const [, body] of css.matchAll(ROOT))
    for (const [name, value] of declarations(body)) vars.set(name, value);

  for (const [, at, selector, body] of css.matchAll(RULE)) {
    const own = /(?:^|\s)\.([\w-]+)/.exec(selector)![1];

    if (at || selector != `.${own}`) {
      names.add(own);
      rules.push({ at, own, selector, style: declarations(body) });
    } else plain.add(own);
  }

  /** Rules for the lowered document. Each outranks what was inlined, which would win otherwise. */
  function rewrite() {
    return rules
      .flatMap(({ at, own, selector, style }) =>
        parts(style, vars, own.replace(/-[^-]*$/, '')).map(([part, given]) => {
          if (!given.size) return '';

          const target = selector
            .replaceAll(`.${own}`, part ? `.${own}-${part}` : `.${own}`)
            .replace(/:where\(((?:[^()]|\([^()]*\))*)\)/g, '$1');
          const body = write(
            new Map(
              Array.from(given, ([name, value]) => [
                name,
                `${value} !important`
              ])
            )
          );

          return `${at}${target}{${body}}${'}'.repeat(at.split('{').length - 1)}`;
        })
      )
      .filter(Boolean)
      .join('\n');
  }

  return { vars, names, plain, write: rewrite };
}

/** Name the classes `css` uses, and drop those that only marked a rule. */
export function reclass(element: Element, css: string, names: Set<string>) {
  const used = (name: string) => new RegExp(`\\.${name}(?![\\w-])`).test(css);

  element.classes = [
    ...new Set(
      element.classes
        .map((name) => name.replace('\0', '-'))
        .filter((name, at) =>
          names.has(name) ||
          element.classes[at].includes('\0') ||
          name.endsWith('-group')
            ? used(name)
            : true
        )
    )
  ];

  for (const child of element.children)
    if (typeof child != 'string') reclass(child, css, names);
}
