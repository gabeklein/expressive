import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseAst, type Plugin } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Model } from '@expressive/mvc';

import { hot as hmr } from './hot';

const APP = "import { jsxDEV } from '@expressive/app/jsx-dev-runtime';\n";

type Result = Promise<{ code: string; map: null } | undefined>;

function transform(code: string, id = '/src/app.js', runtime: string | null = '/mvc/src/hot.js', ssr?: boolean, plugin = hmr()): Result {
  const hook = plugin.transform as Function;
  const resolve = async (entry: string) =>
    runtime && { id: entry.includes('/app/') ? '/app/src/jsx-dev-runtime.js' : entry.includes('/jsx/') ? '/jsx/src/jsx-dev-runtime.js' : runtime };

  return hook.call({ parse: parseAst, resolve }, code, id, ssr === undefined ? undefined : { ssr });
}

async function inject(code: string, ssr?: boolean, plugin?: Plugin) {
  const { code: output } = (await transform(code, undefined, undefined, ssr, plugin))!;

  return output.slice(output.indexOf("\nimport { Model as __Model }"));
}

interface Run {
  locals: Record<string, unknown>;
  replace?: Record<string, unknown>;
  before?: Record<string, unknown>;
  next?: Record<string, unknown>;
  ssr?: boolean;
  data?: Record<string, unknown>;
  at?: number;
  plugin?: Plugin;
}

/** Names a module may declare for itself, so the injected code can't use them bare. */
const OWN = ['URL', 'Number', 'Object', 'console'];

async function run(code: string, options: Run) {
  const { locals, replace = {}, before, next, ssr = false, data = {}, at, plugin } = options;
  const output = await inject(code, ssr, plugin);
  const url = `http://localhost/src/app.js${at ? `?t=${at}` : ''}`;
  const body = output.replace(/^(import|export) .*$/gm, '').replaceAll('import.meta.hot', 'hot').replace('import.meta.url', JSON.stringify(url));
  const hot = { data: Object.assign(data, before && { expressive: before }), accept: vi.fn(), invalidate: vi.fn(), send: vi.fn() };
  const host = { console, URL };
  const accept = vi.fn((_id: string, classes: Record<string, unknown>) => ({ ...classes, ...replace }));

  const refresh = vi.fn();

  const taken = new Function(...OWN, 'hot', 'globalThis', '__accept', '__Model', '__refresh', ...Object.keys(locals), `${body}\nreturn { ${Object.keys(locals).join(', ')} };`)(
    ...OWN, hot, host, accept, Model, refresh, ...Object.values(locals)
  );

  if ('next' in options) hot.accept.mock.calls[0][0](next);

  return { hot, accept, refresh, taken };
}

it('will apply during serve only, after other transforms', () => {
  expect(hmr()).toMatchObject({ apply: 'serve', enforce: 'post' });
});

describe('prebundle', () => {
  const dirs: string[] = [];
  const ALL = { '@expressive/mvc': ['', 'hot'], '@expressive/jsx': ['jsx-runtime', 'jsx-dev-runtime'], '@expressive/app': ['jsx-runtime', 'jsx-dev-runtime'] };
  const IDS = ['@expressive/mvc', '@expressive/mvc/hot', '@expressive/jsx/jsx-runtime', '@expressive/jsx/jsx-dev-runtime', '@expressive/app/jsx-runtime', '@expressive/app/jsx-dev-runtime'];

  function project(packages: Record<string, string[]>, linked?: boolean) {
    const root = mkdtempSync(join(tmpdir(), 'expressive-vite-'));
    dirs.push(root);

    for (const [name, entries] of Object.entries(packages)) {
      const source = join(root, linked ? 'packages' : 'node_modules', name);
      const exports = Object.fromEntries(entries.map((entry) => [entry ? `./${entry}` : '.', `./${entry || 'index'}.js`]));

      mkdirSync(source, { recursive: true });
      writeFileSync(join(source, 'package.json'), JSON.stringify({ name, exports }));
      for (const entry of entries) writeFileSync(join(source, `${entry || 'index'}.js`), '');

      if (linked) {
        mkdirSync(join(root, 'node_modules', '@expressive'), { recursive: true });
        symlinkSync(source, join(root, 'node_modules', name), 'junction');
      }
    }

    return root;
  }

  function include(root: string) {
    return (hmr().config as Function)({ root }).optimizeDeps.include;
  }

  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('will prebundle installed runtimes a transformed module may import', () => {
    const root = project(ALL);

    expect(include(root)).toEqual(IDS);
  });

  it('will not prebundle a linked runtime', () => {
    expect(include(project(ALL, true))).toEqual([]);
  });

  it('will not prebundle a missing runtime', () => {
    expect(include(project({ '@expressive/mvc': ['hot'] }))).toEqual(['@expressive/mvc/hot']);
  });

  it('will resolve from the working directory, or a root relative to it', () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(project(ALL));

    expect((hmr().config as Function)({}).optimizeDeps.include).toEqual(IDS);
    expect(include('.')).toEqual(IDS);
    cwd.mockRestore();
  });
});

describe('skip', () => {
  it.each([
    ['a non-script module', 'class A {}', '/src/app.css'],
    ['the mvc runtime itself', 'class A {}', '/mvc/src/model.js'],
    ['the app runtime itself', 'export const App = () => null;', '/app/src/lazy.js'],
    ['the jsx runtime itself', 'export class Style {}', '/jsx/src/style/stylesheet.js'],
    ['a dependency', 'class A {}', '/node_modules/lib/index.js'],
    ['a module without classes or components', 'export const title = "no class";', undefined],
    ['a module mentioning class without declaring one', 'export const className = "a";', undefined]
  ])('will skip %s', async (_, code, id) => {
    expect(await transform(code, id)).toBeUndefined();
  });

  it('will transform without a resolved runtime', async () => {
    expect(await transform('class A {}', '/src/app.js', null)).toBeDefined();
  });
});

it('will resolve the runtime once', async () => {
  const resolve = vi.fn(async () => ({ id: '/mvc/src/hot.js' }));
  const hook = hmr().transform as Function;
  const context = { parse: parseAst, resolve };

  await hook.call(context, 'class A {}', '/src/a.js');
  await hook.call(context, 'class B {}', '/src/b.js');

  expect(resolve).toHaveBeenCalledTimes(3);
});

it('will name a module by its path from the project root', async () => {
  const plugin = hmr();
  const context = { parse: parseAst, resolve: async () => null };

  (plugin.configResolved as Function)({ root: '/project' });

  const { code } = await (plugin.transform as Function).call(context, 'class A {}', '/project/src/app.js');
  const outside = await (plugin.transform as Function).call(context, 'class A {}', '/elsewhere/app.js');

  expect(code).toContain('accept("/src/app.js",');
  expect(outside.code).toContain('accept("/elsewhere/app.js",');
});

it('will append the binding', async () => {
  const { code, map } = (await transform('class A {}', '/src/app.js?t=123'))!;

  expect(code).toContain(`import { accept as __accept } from '@expressive/mvc/hot';`);
  expect(code).toContain('__accept("/src/app.js", { A })');
  expect(code).toContain('import.meta.hot.accept(');
  expect(map).toBeNull();
});

describe('classes', () => {
  it('will bind top-level classes', async () => {
    const code = await inject('class A {}\nlet B = class {};\nvar C = class {};');

    expect(code).toContain('{ A, B, C }');
    expect(code).toContain('A = __hot.A;');
    expect(code).toContain('B = __hot.B;');
  });

  it('will not bind a class it cannot reassign', async () => {
    expect(await inject('class A {}\nconst B = class {};\nlet c = 1, [d] = [2];')).toContain('{ A }');
  });

  it('will bind exported classes', async () => {
    const code = await inject('export class A {}\nexport default class B {}');

    expect(code).toContain('{ A, B }');
    expect(code).toContain('const __exports = { "A": A, "default": B };');
  });
});

describe('components', () => {
  it('will register top-level function components', async () => {
    const code = await inject(
      APP + 'function App() {}\nconst Card = () => null;\nlet Row = function () {};\nexport default function Page() {}'
    );

    expect(code).toContain(`import { hot as __refresh } from '@expressive/app/jsx-dev-runtime';`);
    expect(code).toContain('__refresh("/src/app.js", { App, Card, Row, Page });');
  });

  it('will register components of a module on the portable runtime', async () => {
    const code = await inject('import { jsx } from "@expressive/jsx/jsx-runtime";\nfunction Card() {}');

    expect(code).toContain('__refresh("/src/app.js", { Card });');
  });

  it('will not register other functions', async () => {
    const code = await inject(
      APP + 'function App() {}\nfunction helper() {}\nconst format = () => 1;\nconst [Pair] = [() => 1];\nconst Value = 1;\nexport default function () {}'
    );

    expect(code).toContain('{ App }');
  });

  it('will bind a module of only components', async () => {
    const code = await inject(APP + 'export const App = () => null;');

    expect(code).not.toContain('__accept');
    expect(code).toContain('__refresh(');
  });

  it('will bind a module of only classes', async () => {
    const code = await inject('export class Store {}');

    expect(code).toContain('__accept(');
    expect(code).not.toContain('__refresh');
  });

  it('will register components of a module importing any app entry', async () => {
    const code = await inject("import { render } from '@expressive/app';\nexport const App = () => null;");

    expect(code).toContain('__refresh("/src/app.js", { App });');
  });

  it.each([
    ['a client module', undefined],
    ['a server module', true]
  ])('will not register components in %s rendered by another runtime', async (_, ssr) => {
    const react = "import { jsxDEV } from 'react/jsx-dev-runtime';\nimport { Html } from '@react-email/components';\n";
    const component = 'export default function Welcome() { return jsxDEV(Html, {}); }';

    expect(await transform(react + component, '/api/src/email.tsx', undefined, ssr)).toBeUndefined();
    expect(await transform(react + 'export class Mailer {}\n' + component, '/api/src/email.tsx', undefined, ssr))
      .toMatchObject({ code: expect.not.stringContaining('@expressive/app') });
  });
});

describe('unnamed default', () => {
  const CARD = 'export function Card() {}\n';
  const code = async (source: string) => (await transform(APP + CARD + source))!.code;

  it.each([
    ['a function', 'export default function () { return jsxDEV("p", {}); }', 'export default function __expressive_default () { return'],
    ['an async function', 'export default async function () { return jsxDEV("p", {}); }', 'export default async function __expressive_default () { return'],
    ['one with a comment', 'export /* default */ default () => jsxDEV("p", {});', 'const __expressive_default = () =>'],
    ['an arrow', 'export default () => jsxDEV("p", {});', 'const __expressive_default = () => jsxDEV("p", {});'],
    ['an expression body', 'export default ({ list }) => { return list.map(() => jsxDEV("li", {})); };', 'const __expressive_default = ({ list }) =>']
  ])('will register %s rendering JSX', async (_, source, bound) => {
    const output = await code(source);

    expect(output).toContain(bound);
    expect(output).toContain('__refresh("/src/app.js", { Card, default: __expressive_default });');
  });

  it('will export a bound expression', async () => {
    expect(await code('export default () => jsxDEV("p", {});')).toContain('export { __expressive_default as default };');
  });

  it('will register one with no other component', async () => {
    expect(await inject(APP + 'export default () => jsxDEV("p", {});')).toContain('{ default: __expressive_default }');
  });

  it.each([
    ['rendering no JSX', APP, '(n) => n * 2'],
    ['of another runtime', "import { jsx } from 'react/jsx-runtime';\n", '() => jsx("p", {})']
  ])('will not register a function %s', async (_, runtime, source) => {
    const { code } = (await transform(`${runtime}class Store {}\nexport default ${source};`))!;

    expect(code).not.toContain('__refresh');
    expect(code).toContain('"default": __expressive_default');
  });

  it('will patch a class', async () => {
    const output = await code('export default class extends Card {}');

    expect(output).toContain('export default class __expressive_default extends Card {}');
    expect(output).toContain('__accept("/src/app.js", { default: __expressive_default })');
    expect(output).toContain('__expressive_default = __hot.default;');
  });
});

describe('exports', () => {
  const exports = async (code: string) =>
    (await inject(`class Store {}\n${code}`)).match(/const __exports = \{ (.*) \};/)![1];

  it.each([
    ['declarations', 'export function helper() {}\nexport let a = 1, [b] = [2];', '"helper": helper, "a": a'],
    ['specifiers by local name', 'export { Store as Model, Store as "with-dash" };', '"Model": Store, "with-dash": Store'],
    ['local exports, not re-exports', "export { other } from './other';\nexport { Store };", '"Store": Store'],
    ['a default declaration', 'export default function App() {}', '"default": App'],
    ['a default specifier', 'export { Store as default };', '"default": Store'],
    ['a default snapshot by local name', 'export default Store;', '"default": Store'],
    ['an unnamed default function', 'export default function () {}', '"default": __expressive_default'],
    ['an unnamed default class', 'export default class {}', '"default": __expressive_default'],
    ['a default expression', 'export default { a: 1 };', '"default": __expressive_default']
  ])('will record %s', async (_, code, expected) => {
    expect(await exports(code)).toBe(expected);
  });
});

it('will not bind classes or components where the module cannot be hot-updated', async () => {
  const output = await inject(APP + 'export class Store {}\nexport const App = () => null;');
  const accept = vi.fn();
  const refresh = vi.fn();

  new Function('hot', '__accept', '__Model', '__refresh', 'Store', 'App', output.replace(/^import .*$/gm, '').replaceAll('import.meta.hot', 'hot').replace('import.meta.url', '""'))(
    undefined, accept, Model, refresh, class Store {}, () => null
  );

  expect(accept).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
});

describe('update', () => {
  class Store extends Model {}
  class Plain {}
  const App = () => null;
  const source = APP + 'export class Store {}\nclass Local {}\nclass Plain {}\nexport const App = () => null;\nexport let value = 1;';
  const locals = { Store, Local: Store, Plain, App, value: 1 };
  const update = (options: Partial<Run>) => run(source, { locals, ...options });

  it('will remember classes on first run', async () => {
    const { hot } = await update({});

    expect(hot.data.expressive).toEqual({ Store, Local: Store, Plain });
    expect(hot.send).not.toHaveBeenCalled();
  });

  it('will keep patched classes', async () => {
    const { hot } = await update({
      locals: { ...locals, Store: class Store extends Model {} },
      replace: { Store },
      before: { Store, Local: Store, Plain: class Plain {} }
    });

    expect(hot.send).not.toHaveBeenCalled();
    expect(hot.invalidate).not.toHaveBeenCalled();
  });

  it('will not let an older module run after a newer one undo it', async () => {
    const data = {};
    const Older = class Store extends Model {};

    await update({ locals, data, at: 2 });
    const { hot, accept, refresh, taken } = await update({ locals: { ...locals, Store: Older }, data, at: 1 });

    expect(accept).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(taken).toMatchObject({ Store, Local: Store, Plain });
    expect(hot.send).not.toHaveBeenCalled();

    expect((await update({ locals, data, at: 3 })).accept).toHaveBeenCalled();
  });

  it('will restart the app for a class it could not patch, saying so', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { hot } = await update({
      locals: { ...locals, Local: class Local extends Model {} },
      before: { Store, Local: class Local extends Model {}, Plain }
    });

    expect(hot.send.mock.calls).toEqual([['expressive:restart']]);
    expect(warn.mock.calls).toEqual([['[expressive] Local (/src/app.js) changed shape, so the app restarts.']]);
    warn.mockRestore();
  });

  it('will leave a class it could not patch to the host on the server', async () => {
    const { hot } = await update({
      locals: { ...locals, Local: class Local extends Model {} },
      before: { Store, Local: Store, Plain },
      ssr: true
    });

    expect(hot.invalidate).not.toHaveBeenCalled();
    expect(hot.send).not.toHaveBeenCalled();
  });

  it('will compare an update with the last one, though the module ran before it', async () => {
    const { hot } = await update({});
    const [[apply]] = hot.accept.mock.calls;

    apply({ ...locals, value: 2 });
    apply({ ...locals, value: 2 });
    expect(hot.invalidate).toHaveBeenCalledTimes(1);

    apply({ ...locals, value: 1 });
    expect(hot.invalidate).toHaveBeenCalledTimes(2);
  });

  it.each([false, true])('will invalidate importers of a changed plain export (ssr: %s)', async (ssr) => {
    const { hot } = await update({ next: { Store, App, value: 2 }, ssr });

    expect(hot.invalidate).toHaveBeenCalledWith('"value" export cannot be hot-patched.');
  });

  it('will keep device-only code out of the server', async () => {
    const code = await inject('export class Vault { #key = 1; }', true);

    expect(code).not.toMatch(/restart|\.send\(/);
  });

  it('will ignore a class no longer declared', async () => {
    const { hot } = await run('class Store {}', { locals: { Store }, before: { Store, Gone: Store } });

    expect(hot.send).not.toHaveBeenCalled();
  });

  it.each([
    ['no next exports', undefined],
    ['a changed Model class, left to the restart', { Store: class Store extends Model {}, App, value: 1 }],
    ['a changed component', { Store, App: () => null, value: 1 }]
  ])('will not invalidate for %s', async (_, next) => {
    const { hot } = await update({ next });

    expect(hot.invalidate).not.toHaveBeenCalled();
  });
});

describe('replaced export', () => {
  class Store extends Model {}
  const App = () => null;
  const page = APP + 'export default () => jsxDEV("p", {});';

  async function edit(from: string, before: Record<string, unknown>, to: string, after: Record<string, unknown>, next: Record<string, unknown>) {
    const plugin = hmr();
    const data = {};
    const { hot } = await run(from, { locals: before, data, plugin });
    const [[apply]] = hot.accept.mock.calls;

    await run(to, { locals: after, data, plugin });
    apply(next);

    return { hot, apply };
  }

  it('will refresh an edited unnamed default', async () => {
    const next = () => 1;
    const { hot } = await edit(page, { __expressive_default: App }, page, { __expressive_default: next }, { default: next });

    expect(hot.invalidate).not.toHaveBeenCalled();
  });

  it.each([
    ['an unnamed default takes a name', page, { __expressive_default: App }, APP + 'export default function Page() {}', { Page: () => 1 }, 'Page'],
    ['an unnamed default stops rendering JSX', page, { __expressive_default: App }, APP + 'export default () => null;', { __expressive_default: () => null }, '__expressive_default'],
    ['a component becomes a class', APP + 'export default function Page() {}', { Page: App }, 'export default class Page {}', { Page: Store }, 'Page'],
    ['a class outside the binding changes', 'class A {}\nexport default mixin();', { A: Store, __expressive_default: Store }, 'class A {}\nexport default mixin();', { A: Store, __expressive_default: class extends Model {} }, '__expressive_default']
  ])('will invalidate importers when %s', async (_, from, before, to, after, local) => {
    const { hot } = await edit(from, before, to, after, { default: (after as any)[local] });

    expect(hot.invalidate).toHaveBeenCalledOnce();
    expect(hot.invalidate).toHaveBeenCalledWith('"default" export cannot be hot-patched.');
  });
});

it('will reload the device where a module asks to restart', () => {
  const ws = { on: vi.fn(), send: vi.fn() };

  (hmr().configureServer as Function)({ ws });

  const [event, restart] = ws.on.mock.calls[0];

  restart();
  expect(event).toBe('expressive:restart');
  expect(ws.send).toHaveBeenCalledWith({ type: 'full-reload' });
});

describe('private members', () => {
  class Vault extends Model {}
  const source = 'export class Vault { #key = 1; }\nclass Open {}';
  const note =
    '[expressive] Vault (/src/app.js) declares #private members, so edits to its module restart the app. Use _ properties instead to keep HMR.';

  const degrade = (options: Partial<Run> = {}) =>
    run(source, { locals: { Vault, Open: Vault }, before: { Vault: class Vault extends Model {}, Open: Vault }, ...options });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('will note only classes declaring them', async () => {
    const code = await inject('class A { #a; }\nlet B = class { #b() {} };\nclass C { c = 1; }');

    expect(code).toContain('"A":"[expressive] A (/src/app.js)');
    expect(code).toContain('"B":"[expressive] B (/src/app.js)');
    expect(code).not.toContain('"C":"[expressive]');
  });

  it('will warn as one restarts the app', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { hot } = await degrade();

    expect(warn.mock.calls).toEqual([[note]]);
    expect(hot.send).toHaveBeenCalledOnce();
  });

  it('will warn once on the server', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const data = {};

    await run(source, { locals: { Vault, Open: Vault }, ssr: true, data });
    await degrade({ ssr: true, data });
    const last = await degrade({ ssr: true, data });

    expect(warn).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith(note.replace('restart the app', 'replace it instead of patching'));
    expect(last.hot.invalidate).not.toHaveBeenCalled();
  });
});
