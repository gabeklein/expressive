import { documentOf } from '@expressive/jsx';
import type { Claim, Declaration, Styles, StyleTarget } from '@expressive/jsx';

type Position = [depth: number, ordinal: number];

const ENTRY = /^\s*\/\*(\d+),(-?[\d.]+)\*\/(.*)\{/;
const OWN = /(?:^|\s)\.([\w-]+)/;
const known = new WeakMap<StyleTarget, Styles>();
const roots = new WeakMap<Document, Map<object, HTMLStyleElement>>();

function stylesOf(target: StyleTarget): Styles {
  let styles = known.get(target);

  if (!styles) {
    const isDocument = target.nodeType == 9;

    styles = isDocument ? sheet(target as Document) : adopted(target as ShadowRoot);
    known.set(target, styles);
  }

  return styles;
}

function sheet(document: Document): Styles {
  let element: HTMLStyleElement | undefined;
  let names: Set<string> | undefined;
  let positions: Position[] = [];

  const styles: Styles = {
    open() {
      const found = !element && prerendered(document);

      if (found) {
        [element, names, positions] = found;
        styles.hashed = true;
      }
      else {
        names = undefined;
        element?.remove();
        element = document.createElement('style');
        document.head.append(element);
      }

      element.dataset.expressive = 'dom';
    },
    live: () => !!element?.sheet,
    has: (prelude) => !!names?.has(prelude),
    insert(rule, index) {
      const { sheet } = element!;

      if (!names) return sheet!.insertRule(rule, index);

      const [, depth, ordinal] = ENTRY.exec(rule)!;

      index = positions.findIndex(([d, o]) => d > +depth || d == +depth && o > +ordinal);
      if (index < 0) index = positions.length;

      sheet!.insertRule(rule, index);
      positions.splice(index, 0, [+depth, +ordinal]);
    },
    root: (key, css) => root(document, key, css),
    serialize: (declarations) => serialize(document, declarations)
  };

  return styles;
}

function prerendered(document: Document): [HTMLStyleElement, Set<string>, Position[]] | undefined {
  for (const element of document.head.querySelectorAll<HTMLStyleElement>('style:not([data-expressive])')) {
    const text = element.textContent!;

    if (!element.sheet || !ENTRY.test(text)) continue;

    const rules = element.sheet.cssRules;
    const names = new Set<string>();
    const positions: Position[] = [];

    for (const [, depth, ordinal, prelude] of text.matchAll(new RegExp(ENTRY.source, 'gm'))) {
      const rule = rules[positions.length];
      const selector = rule && selectorOf(rule);

      if (!rule || selector && own(selector) != own(prelude.slice(prelude.lastIndexOf('{') + 1))) continue;

      names.add(prelude);
      positions.push([+depth, +ordinal]);
    }

    return [element, names, positions];
  }
}

function selectorOf(rule: CSSRule | undefined): string | undefined {
  while (rule && !('selectorText' in rule)) rule = (rule as CSSGroupingRule).cssRules[0];
  return rule && (rule as CSSStyleRule).selectorText;
}

function own(selector: string) {
  return selector.match(OWN)?.[1];
}

function adopted(shadow: ShadowRoot): Styles {
  const document = documentOf(shadow);
  let sheet: CSSStyleSheet | undefined;

  return {
    open() {
      sheet = new (document.defaultView!.CSSStyleSheet)();
      shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, sheet];
    },
    live: () => !!sheet && shadow.adoptedStyleSheets.includes(sheet),
    insert: (rule, index) => sheet!.insertRule(rule, index),
    root: (key, css) => root(document, key, css),
    serialize: (declarations) => serialize(document, declarations)
  };
}

function root(document: Document, key: object, css: string) {
  let elements = roots.get(document);
  if (!elements) roots.set(document, (elements = new Map()));

  let element = elements.get(key);

  if (!element?.isConnected) {
    element = document.createElement('style');
    element.dataset.expressive = 'root';
    document.head.append(element);
    elements.set(key, element);
  }

  if (element.textContent !== css) element.textContent = css;
}

function kebab(key: string) {
  if (key.startsWith('--')) return key;
  if (key == 'cssFloat') return 'float';
  return key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`).replace(/^(webkit|ms)-/, '-$1-');
}

const IMPORTANT = /^(.*?)\s*!\s*important\s*$/is;

function applyDeclarations(style: CSSStyleDeclaration, declarations: Declaration, previous: Declaration = {}) {
  const target = style as any;

  for (const key of Object.keys({ ...previous, ...declarations })) {
    const value = declarations[key];
    const important = typeof value == 'string' && IMPORTANT.exec(value);

    if (important) {
      style.setProperty(kebab(key), important[1], 'important');
      continue;
    }

    if (key.startsWith('--')) {
      style.setProperty(key, value == null ? '' : String(value));
      continue;
    }

    if (typeof value == 'number') target[key] = '';
    target[key] = value == null ? '' : value;
    if (typeof value == 'number' && value !== 0 && !target[key]) target[key] = `${value}px`;
  }
}

function serialize(document: Document, declarations: Declaration) {
  const value = document.createElement('div').style;

  return Object.keys(declarations).map((key) => {
    value.cssText = '';
    applyDeclarations(value, { [key]: declarations[key] });
    return value.cssText;
  }).filter(Boolean).join(' ');
}

function applyClaim(element: Element, before: Claim | undefined, after: Claim) {
  const previous = before || { className: '', declarations: {} };

  if (previous.className !== after.className) {
    if (after.className) element.setAttribute('class', after.className);
    else element.removeAttribute('class');
  }

  if (Object.keys({ ...previous.declarations, ...after.declarations }).length)
    applyDeclarations((element as HTMLElement).style, after.declarations, previous.declarations);
}

export { applyClaim, applyDeclarations, kebab, serialize, stylesOf };
