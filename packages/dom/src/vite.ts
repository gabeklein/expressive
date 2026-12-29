import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import type { Plugin } from 'vite';

type Node = { type: string; [key: string]: any };

const SOURCE = /\.[cm]?[jt]sx?$/;
const INSTALLED = /[\\/]node_modules[\\/]/;
const PACKAGE = /^@[^/]+\/[^/]+/;
const RUNTIMES = ['@expressive/mvc', '@expressive/mvc/hot', '@expressive/jsx/jsx-runtime', '@expressive/jsx/jsx-dev-runtime', '@expressive/dom/jsx-runtime', '@expressive/dom/jsx-dev-runtime'];

const COMPONENT = /^[A-Z]/;
const RENDERER = /^@expressive\/(dom|jsx)(\/|$)/;
const FUNCTION = ['ArrowFunctionExpression', 'FunctionExpression'];
const RUNTIME = /\/jsx-(dev-)?runtime$/;
const DOM_RUNTIME = '@expressive/dom/jsx-dev-runtime';
const REEXPORT = /\b(?:export\s*\*|(?:import|export)\s*\{[^}]*\bhot\b[^}]*\})\s*from\s*["']([^"']+\/jsx-dev-runtime)["']/g;
const DEFAULT = '__expressive_default';

const imports = (body: Node[]) => body.filter((node) => node.type == 'ImportDeclaration');

function calls(node: any, names: Set<string>): boolean {
  if (!node || typeof node != 'object') return false;
  if (node.type == 'CallExpression' && names.has(node.callee.name)) return true;

  return Object.values(node).some((child) => calls(child, names));
}

/**
 * Name an unnamed default export, so it can be bound like any other. A function
 * or class takes the name in its declaration, any other expression a `const`.
 */
function nameDefault(code: string, body: Node[]) {
  const node = body.find((node) => node.type == 'ExportDefaultDeclaration');

  if (!node || node.declaration.id || node.declaration.type == 'Identifier') return code;

  const { declaration } = node;

  if (/Declaration$/.test(declaration.type))
    return code.slice(0, declaration.start) + code.slice(declaration.start).replace(/^(class|(?:async\s+)?function(?:\s*\*)?)\s*/, `$1 ${DEFAULT} `);

  return `${code.slice(0, node.start)}${code.slice(node.start).replace(/^export(?:\s|\/\*[^]*?\*\/|\/\/.*)*default\b/, `const ${DEFAULT} =`)}\nexport { ${DEFAULT} as default };`;
}

/**
 * Top-level classes a module can reassign, those declaring private members,
 * function components by name if dom renders it, and its exports by local
 * binding. An unnamed default is a component if it renders JSX.
 */
function scan(body: Node[], rendered: boolean) {
  const classes: string[] = [];
  const hidden: string[] = [];
  const components: string[] = [];
  const exports: Record<string, string> = {};
  const jsx = new Set<string>(
    imports(body).flatMap(({ source, specifiers }) => (RUNTIME.test(source.value) ? specifiers.map(({ local }: Node) => local.name) : []))
  );

  function add(name: string, node: Node) {
    classes.push(name);

    if (node.body.body.some((member: Node) => member.key?.type == 'PrivateIdentifier')) hidden.push(name);
  }

  function collect(node: Node) {
    if (node.type == 'ClassDeclaration' && node.id) add(node.id.name, node);
    else if (node.type == 'FunctionDeclaration' && rendered && COMPONENT.test(node.id?.name)) components.push(node.id.name);
    else if (node.type == 'VariableDeclaration')
      for (const { id, init } of node.declarations) {
        if (id.type != 'Identifier') continue;
        if (init?.type == 'ClassExpression' && node.kind != 'const') add(id.name, init);
        else if (rendered && FUNCTION.includes(init?.type) && COMPONENT.test(id.name)) components.push(id.name);
      }
  }

  function names(node: Node): string[] {
    if (node.type == 'VariableDeclaration')
      return node.declarations.flatMap(({ id }: Node) => (id.type == 'Identifier' ? [id.name] : []));

    return [node.id.name];
  }

  for (const node of body) {
    if (node.type == 'ExportNamedDeclaration') {
      if (node.declaration) {
        collect(node.declaration);
        for (const name of names(node.declaration)) exports[name] = name;
      } else if (!node.source)
        for (const { local, exported } of node.specifiers)
          exports[exported.name ?? exported.value] = local.name;
    } else if (node.type == 'ExportDefaultDeclaration') {
      const { declaration } = node;

      if (declaration.id || declaration.type == 'Identifier') {
        collect(declaration);
        exports.default = (declaration.id || declaration).name;
      } else {
        exports.default = DEFAULT;
        if (declaration.type == 'ClassDeclaration') add(DEFAULT, declaration);
        else if (rendered && [...FUNCTION, 'FunctionDeclaration'].includes(declaration.type) && calls(declaration, jsx)) components.push(DEFAULT);
      }
    } else collect(node);
  }

  return { classes, hidden, components, exports };
}

const server = (notes: Record<string, string>, list: string) => `\
  const __notes = ${JSON.stringify(notes)};
  const __before = import.meta.hot.data.expressive;
  const __classes = (import.meta.hot.data.expressive = { ${list} });
  const __warned = (import.meta.hot.data.warned ||= {});
  for (const key in __notes)
    if (__before && __classes[key] !== __before[key] && !__warned[key]) {
      __warned[key] = true;
      globalThis.console.warn(__notes[key]);
    }`;

const browser = (id: string, notes: Record<string, string>, list: string) => `\
  const __notes = ${JSON.stringify(notes)};
  const __flag = (key) => 'expressive:private:' + ${id} + ':' + key;
  for (const key in __notes)
    try {
      if (globalThis.sessionStorage.getItem(__flag(key)) == 'due') {
        globalThis.console.warn(__notes[key]);
        globalThis.sessionStorage.setItem(__flag(key), 'shown');
      }
    } catch {}
  const __before = import.meta.hot.data.expressive;
  const __classes = (import.meta.hot.data.expressive = { ${list} });
  for (const key in __before)
    if (__classes[key] !== __before[key] && __classes[key]?.prototype instanceof __Model) {
      const note = __notes[key];
      if (note)
        try {
          if (!globalThis.sessionStorage.getItem(__flag(key))) globalThis.sessionStorage.setItem(__flag(key), 'due');
        } catch {
          globalThis.console.warn(note);
        }
      globalThis.dispatchEvent(new globalThis.CustomEvent('expressive:reload', { detail: { module: ${id}, class: key, reason: note ? 'private members' : 'class changed shape' } }));
      globalThis.location.reload();
      break;
    }`;

/** The name a binding is known by - `default` for an unnamed default export. */
const keyOf = (name: string) => (name == DEFAULT ? 'default' : name);
const record = (names: string[]) => names.map((name) => (name == DEFAULT ? `default: ${name}` : name)).join(', ');

const patchClasses = (id: string, classes: string[]) => `\
  const __hot = __accept(${id}, { ${record(classes)} });
  ${classes.map((name) => `${name} = __hot.${keyOf(name)};`).join('\n  ')}`;

/** In an import cycle, a module saved again as it loads runs after its newer version. It then takes the classes in place and changes nothing. */
const newest = (classes: string[], update: string) => `\
  const __at = +new globalThis.URL(import.meta.url).searchParams.get('t');
  if (__at < import.meta.hot.data.expressiveAt) {
  ${classes.map((name) => `  ${name} = import.meta.hot.data.expressive.${keyOf(name)} || ${name};`).join('\n  ')}
  } else {
  import.meta.hot.data.expressiveAt = __at;
${update}
  }`;

/**
 * An export is hot-patched only while it stays the same class or component - its
 * name and kind match in both versions. Any other changed export invalidates importers.
 */
const acceptUpdates = (update: string, record: string) => `\
if (import.meta.hot) {
${update}
  const __exports = { ${record} };
  let __bound = import.meta.hot.data.expressiveBound;
  import.meta.hot.accept((next) => {
    if (!next) return;
    const __next = import.meta.hot.data.expressiveBound;
    let changed;
    for (const key in __exports) {
      const after = next[key];
      const kept = __bound[key] && __bound[key] == __next[key] && (__bound[key].startsWith('function') || after?.prototype instanceof __Model);
      if (after !== __exports[key] && !kept) changed ||= key;
      __exports[key] = after;
    }
    __bound = __next;
    if (changed) import.meta.hot.invalidate(\`"\${changed}" export cannot be hot-patched.\`);
  });
}`;

/**
 * Bind a module's classes to `hot.accept` and its function components to dom's
 * refresh. A Model class it could not patch reloads the page; after an update,
 * a changed component re-renders in place and any other changed export
 * invalidates importers.
 */
function inject(id: string, { classes, hidden, components, exports }: ReturnType<typeof scan>, refresh?: string, ssr = false) {
  const key = JSON.stringify(id);
  const list = record(classes);
  const exported = Object.entries(exports).map(([name, local]) => `${JSON.stringify(name)}: ${local}`);
  const bound = Object.fromEntries(
    Object.entries(exports).flatMap(([name, local]) =>
      classes.includes(local) ? [[name, `class ${local}`]] : components.includes(local) ? [[name, `function ${local}`]] : []
    )
  );
  const effect = ssr ? 'replace it instead of patching' : 'will trigger a full reload';
  const notes = Object.fromEntries(
    hidden.map(keyOf).map((name) => [name, `[expressive] ${name} (${id}) declares #private members, so edits to its module ${effect}. Use _ properties instead to keep HMR.`])
  );
  const replace = ssr ? server(notes, list) : browser(key, notes, list);
  const update = [
    classes.length && patchClasses(key, classes),
    components.length && `  __refresh(${key}, { ${record(components)} });`,
    `  import.meta.hot.data.expressiveBound = ${JSON.stringify(bound)};`,
    replace
  ].filter(Boolean).join('\n');
  const lines = [
    `import { Model as __Model } from '@expressive/mvc';`,
    classes.length && `import { accept as __accept } from '@expressive/mvc/hot';`,
    components.length && `import { hot as __refresh } from '${refresh}';`,
    acceptUpdates(ssr ? update : newest(classes, update), exported.join(', '))
  ];

  return `\n${lines.filter(Boolean).join('\n')}\n`;
}

/** Hot-patch classes and refresh function components in place during `vite` dev. */
export default function expressive(): Plugin {
  let root = '';
  let runtime: Promise<(string | null | undefined)[]> | undefined;
  let locate: (id: string, importer: string) => Promise<string | undefined> = async () => undefined;

  const seen = new Set<string>();
  const runtimes = new Map<string, Promise<boolean>>();

  /** Whether a dev runtime has dom's `hot` to export - it is dom's or jsx's own, or another package's that re-exports one. */
  async function refreshes(source: string, importer: string, passed: string[] = []): Promise<boolean> {
    if (RENDERER.test(source)) return true;
    if (passed.includes(source)) return false;

    const file = (await locate(source, importer).catch(() => undefined))?.split('?')[0];

    if (!file) return false;

    const text = await readFile(file, 'utf8').catch(() => '');

    for (const [, from] of text.matchAll(REEXPORT)) if (await refreshes(from, file, [...passed, source])) return true;

    return false;
  }

  /** Where a module dom renders imports `hot` from - its own runtime, since dom may not resolve from an app on another package's. */
  async function refresher(body: Node[], importer: string) {
    const sources = imports(body).map(({ source }) => source.value as string);

    for (const source of sources) {
      if (RENDERER.test(source) || !RUNTIME.test(source)) continue;

      const dev = source.replace(RUNTIME, '/jsx-dev-runtime');

      if (!runtimes.has(dev)) runtimes.set(dev, refreshes(dev, importer));
      if (await runtimes.get(dev)) return dev;
    }

    return sources.some((source) => RENDERER.test(source)) ? DOM_RUNTIME : undefined;
  }

  return {
    name: '@expressive/dom:hot',
    apply: 'serve',
    enforce: 'post',
    config(config) {
      const project = resolve(config.root || '');
      const from = createRequire(join(project, 'package.json'));
      const include = RUNTIMES.filter((id) => {
        const [name] = PACKAGE.exec(id)!;
        const reached = from.resolve.paths(id)!.some((path) => !relative(dirname(path), project).startsWith('..') && existsSync(join(path, name)));

        try {
          return reached && INSTALLED.test(from.resolve(id));
        } catch {
          return false;
        }
      });

      return { optimizeDeps: { include } };
    },
    configResolved(config) {
      root = config.root;
      locate = config.createResolver?.() ?? locate;
    },
    async transform(code, id, options) {
      const [file] = id.split('?');

      if (!SOURCE.test(file) || file.includes('/node_modules/')) return;

      runtime ||= (async () => {
        const mvc = await this.resolve('@expressive/mvc/hot');
        const dom = await this.resolve('@expressive/dom/jsx-dev-runtime');
        const jsx = dom && await this.resolve('@expressive/jsx/jsx-dev-runtime', dom.id);

        return [mvc, dom, jsx].map((found) => found && dirname(found.id));
      })();

      for (const own of await runtime) if (own && file.startsWith(own)) return;

      const body = this.parse(code).body as Node[];
      const refresh = await refresher(body, file);
      const found = scan(body, !!refresh);

      if (found.classes.length || found.components.length) seen.add(file);
      else if (!seen.has(file)) return;

      return { code: nameDefault(code, body) + inject(file.startsWith(root + '/') ? file.slice(root.length) : file, found, refresh, options?.ssr), map: null };
    }
  };
}
