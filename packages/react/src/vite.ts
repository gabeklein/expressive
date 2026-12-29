import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import type { Plugin } from 'vite';

type Node = { type: string; [key: string]: any };

const SOURCE = /\.[cm]?[jt]sx?$/;
const INSTALLED = /[\\/]node_modules[\\/]/;
const RUNTIMES = ['@expressive/mvc', '@expressive/mvc/hot'];
const STYLED = '@expressive/react/jsx-dev-runtime';
const REFRESH_REG = 'function $RefreshReg$(';
const REFRESH_SIG = 'function $RefreshSig$(';
const DEFAULT = '__expressive_default';

function installed(root: string) {
  const from = createRequire(resolve(root, 'package.json'));

  return (id: string) => {
    try {
      return INSTALLED.test(from.resolve(id));
    } catch {
      return false;
    }
  };
}

function refresh(code: string) {
  if (!code.includes(STYLED) || !code.includes(REFRESH_REG) || !code.includes(REFRESH_SIG)) return;

  return code
    .replace(REFRESH_REG, 'function __reg$(')
    .replace(REFRESH_SIG, 'function __sig$(') + `
import { hosted as __hosted } from '${STYLED}';
function $RefreshReg$(type, id) {
  const host = __hosted(type);
  if (host) __reg$(host, id + '%styled');
  return __reg$(type, id);
}
function $RefreshSig$() {
  const own = __sig$();
  const host = __sig$();
  return function (type, key, forceReset, getCustomHooks) {
    if (typeof key != 'string') host();
    else {
      const wrapper = __hosted(type);
      if (wrapper) host(wrapper, key, forceReset, getCustomHooks);
    }
    return own(type, key, forceReset, getCustomHooks);
  };
}
`;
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
 * and its exports by local binding.
 */
function scan(body: Node[]) {
  const classes: string[] = [];
  const hidden: string[] = [];
  const exports: Record<string, string> = {};

  function add(name: string, node: Node) {
    classes.push(name);

    if (node.body.body.some((member: Node) => member.key?.type == 'PrivateIdentifier')) hidden.push(name);
  }

  function collect(node: Node) {
    if (node.type == 'ClassDeclaration' && node.id) add(node.id.name, node);
    else if (node.type == 'VariableDeclaration' && node.kind != 'const')
      for (const { id, init } of node.declarations)
        if (id.type == 'Identifier' && init?.type == 'ClassExpression') add(id.name, init);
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
      }
    } else collect(node);
  }

  return { classes, hidden, exports };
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

/** plugin-react has each module import itself, so one saved again as it loads runs after its newer version. It then takes the classes in place and changes nothing. */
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
      const { prototype, name } = after ?? {};
      const hosted = __bound[key]?.startsWith('class ') ? prototype instanceof __Model || prototype?.isReactComponent : !(prototype instanceof __Model) && typeof after == 'function' && /^[A-Z]/.test(name);
      if (after !== __exports[key] && !(hosted && __bound[key] && __bound[key] == __next[key])) changed ||= key;
      __exports[key] = after;
    }
    __bound = __next;
    if (changed) import.meta.hot.invalidate(\`"\${changed}" export cannot be hot-patched.\`);
  });
}`;

/**
 * Bind a module's classes to `hot.accept`. A Model class it could not patch
 * reloads the page; after an update, a changed component is left to React
 * Refresh and any other changed export invalidates importers.
 */
function inject(id: string, { classes, hidden, exports }: ReturnType<typeof scan>, ssr = false) {
  const key = JSON.stringify(id);
  const list = record(classes);
  const exported = Object.entries(exports).map(([name, local]) => `${JSON.stringify(name)}: ${local}`);
  const bound = Object.fromEntries(Object.entries(exports).map(([name, local]) => [name, classes.includes(local) ? `class ${local}` : local]));
  const effect = ssr ? 'replace it instead of patching' : 'will trigger a full reload';
  const notes = Object.fromEntries(
    hidden.map(keyOf).map((name) => [name, `[expressive] ${name} (${id}) declares #private members, so edits to its module ${effect}. Use _ properties instead to keep HMR.`])
  );
  const replace = ssr ? server(notes, list) : browser(key, notes, list);
  const update = [
    patchClasses(key, classes),
    `  import.meta.hot.data.expressiveBound = ${JSON.stringify(bound)};`,
    replace
  ].join('\n');

  const lines = [
    `import { Model as __Model } from '@expressive/mvc';`,
    `import { accept as __accept } from '@expressive/mvc/hot';`,
    acceptUpdates(ssr ? update : newest(classes, update), exported.join(', '))
  ];

  return `\n${lines.join('\n')}\n`;
}

/** Hot-patch Model and Component classes in place during `vite` dev. */
export default function expressive(): Plugin {
  let root = '';
  let runtime: Promise<string | null | undefined> | undefined;
  let warned = false;

  const seen = new Set<string>();

  return {
    name: '@expressive/react:hot',
    apply: 'serve',
    enforce: 'post',
    config(config) {
      return { optimizeDeps: { include: RUNTIMES.filter(installed(config.root || '')) } };
    },
    configResolved(config) {
      const prebundled = installed(config.root);

      root = config.root;

      if (config.optimizeDeps.include)
        config.optimizeDeps.include = config.optimizeDeps.include.filter((id) => !id.startsWith('@expressive/') || prebundled(id.split('>')[0].trim()));
    },
    async transform(source, id, options) {
      const [file] = id.split('?');

      if (!SOURCE.test(file) || file.includes('/node_modules/')) return;

      const styled = options?.ssr ? undefined : refresh(source);
      const code = styled || source;

      if (!styled && !options?.ssr && !warned && source.includes(STYLED) && source.includes('$RefreshReg$')) {
        warned = true;
        console.warn('[expressive] Styled components need @vitejs/plugin-react 5 for React Refresh - edits to them will not refresh.');
      }

      if (!code.includes('class') && !seen.has(file)) return styled && { code, map: null };

      runtime ||= this.resolve('@expressive/mvc/hot').then((found) => found && dirname(found.id));

      const own = await runtime;

      if (own && file.startsWith(own)) return styled && { code, map: null };

      const body = this.parse(code).body as Node[];
      const found = scan(body);

      if (found.classes.length) seen.add(file);
      else if (!seen.has(file)) return styled && { code, map: null };

      return { code: nameDefault(code, body) + inject(file.startsWith(root + '/') ? file.slice(root.length) : file, found, options?.ssr), map: null };
    }
  };
}
