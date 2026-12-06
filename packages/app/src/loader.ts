import { parse } from 'acorn';
import { relative, sep } from 'node:path';

type Node = { type: string; [key: string]: any };

interface Context {
  hot?: boolean;
  rootContext: string;
  resourcePath: string;
  callback(error: null, source: string, map?: unknown): void;
}

const COMPONENT = /^[A-Z]/;
const RENDERER = /^@expressive\/(app|jsx)(\/|$)/;
const FUNCTION = ['ArrowFunctionExpression', 'FunctionExpression'];
const INSTALLED = /[\\/]node_modules[\\/]/;

/**
 * Top-level classes a module can reassign, those declaring private members,
 * function components by name if it imports app, and its exports by local binding.
 */
function scan(body: Node[]) {
  const classes: string[] = [];
  const hidden: string[] = [];
  const components: string[] = [];
  const exports: Record<string, string> = {};
  const rendered = body.some((node) => node.type == 'ImportDeclaration' && RENDERER.test(node.source.value));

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

      collect(declaration);

      if (declaration.id) exports.default = declaration.id.name;
    } else collect(node);
  }

  return { classes, hidden, components, exports };
}

const patchClasses = (id: string, classes: string[]) => `\
{
  const __hot = __accept(${id}, { ${classes.join(', ')} });
  ${classes.map((name) => `${name} = __hot.${name};`).join('\n  ')}
}`;

const acceptUpdates = (id: string, notes: Record<string, string>, list: string, record: string, refresh: string[]) => `\
if (module.hot) {
  const __notes = ${JSON.stringify(notes)};
  const __data = module.hot.data || {};
  const __classes = { ${list} };
  const __exports = { ${record} };
  let __restart, __stale;
  for (const key in __data.classes)
    if (__classes[key] !== __data.classes[key] && __classes[key]?.prototype instanceof __Model) {
      if (__notes[key]) console.warn(__notes[key]);
      __restart = key;
    }
  if (!__data.invalidated)
    for (const key in __data.exports) {
      const after = __exports[key];
      if (after !== __data.exports[key] && !(after?.prototype instanceof __Model) && !${JSON.stringify(refresh)}.includes(key)) __stale = key;
    }
  module.hot.dispose((data) => {
    data.classes = __classes;
    data.exports = __exports;
    data.invalidated = !!__stale;
  });
  if (__restart) {
    const message = '[expressive] "' + __restart + '" (' + ${id} + ') cannot be hot-patched; restarting.';
    console.warn(message);
    throw new Error(message);
  }
  if (__stale) module.hot.invalidate();
  else module.hot.accept();
}`;

/**
 * Bind a module's classes to `hot.accept` and its function components to jsx's
 * refresh. A Model class it could not patch throws, which fails the update and
 * restarts the app. Any other changed export invalidates importers once.
 */
function inject(id: string, body: Node[]) {
  const { classes, hidden, components, exports } = scan(body);

  if (!classes.length && !components.length) return '';

  const key = JSON.stringify(id);
  const record = Object.entries(exports).map(([name, local]) => `${JSON.stringify(name)}: ${local}`);
  const refresh = Object.keys(exports).filter((name) => components.includes(exports[name]));
  const notes = Object.fromEntries(
    hidden.map((name) => [name, `[expressive] ${name} (${id}) declares #private members, so edits to its module restart the app. Use _ properties instead to keep HMR.`])
  );
  const lines = [
    `import { Model as __Model } from '@expressive/mvc';`,
    classes.length && `import { accept as __accept } from '@expressive/mvc/hot';`,
    components.length && `import { hot as __refresh } from '@expressive/app/jsx-dev-runtime';`,
    classes.length && patchClasses(key, classes),
    components.length && `__refresh(${key}, { ${components.join(', ')} });`,
    acceptUpdates(key, notes, classes.join(', '), record.join(', '), refresh)
  ];

  return `\n${lines.filter(Boolean).join('\n')}\n`;
}

/** Webpack loader behind `expressive(webpack)` - appends hot patching to app modules under HMR. */
export default function loader(this: Context, source: string, map?: unknown) {
  const { rootContext: root, resourcePath: file } = this;

  if (!this.hot || INSTALLED.test(file)) return this.callback(null, source, map);

  const { body } = parse(source, { ecmaVersion: 'latest', sourceType: 'module' }) as unknown as { body: Node[] };
  const output = inject('/' + relative(root, file).split(sep).join('/'), body);

  this.callback(null, output ? source + output : source, map);
}
