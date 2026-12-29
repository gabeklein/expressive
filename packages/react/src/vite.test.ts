import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseAst, type Plugin } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Model } from '@expressive/mvc';

import expressive from './vite';

type Result = Promise<{ code: string; map: null } | undefined>;

function transform(code: string, id = '/src/app.js', runtime: string | null = '/mvc/src/hot.js', ssr?: boolean, plugin = expressive()): Result {
  const hook = plugin.transform as Function;
  const resolve = async () => runtime && { id: runtime };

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
  ssr?: boolean;
  data?: Record<string, unknown>;
  at?: number;
  plugin?: Plugin;
}

async function run(code: string, { locals, replace = {}, before, ssr = false, data = {}, at, plugin }: Run) {
  const output = await inject(code, ssr, plugin);
  const url = `http://localhost/src/app.js${at ? `?t=${at}` : ''}`;
  const body = output.replace(/^import .*$/gm, '').replaceAll('import.meta.hot', 'hot').replace('import.meta.url', JSON.stringify(url));
  const hot = { data: Object.assign(data, before && { expressive: before }), accept: vi.fn(), invalidate: vi.fn() };
  const location = ssr ? undefined : { reload: vi.fn() };
  const host = { console, CustomEvent, dispatchEvent: (event: Event) => dispatchEvent(event), location, sessionStorage, URL };
  const accept = vi.fn((_id: string, classes: Record<string, unknown>) => ({ ...classes, ...replace }));

  const taken = new Function('hot', 'globalThis', '__accept', '__Model', ...Object.keys(locals), `${body}\nreturn { ${Object.keys(locals).join(', ')} };`)(
    hot, host, accept, Model, ...Object.values(locals)
  );

  return { hot, accept, taken, location: location! };
}

it('will apply during serve only, after other transforms', () => {
  expect(expressive()).toMatchObject({ apply: 'serve', enforce: 'post' });
});

it('will not bind classes where the module cannot be hot-updated', async () => {
  const output = await inject('export class Store {}');
  const accept = vi.fn();

  new Function('hot', '__accept', '__Model', 'Store', output.replace(/^import .*$/gm, '').replaceAll('import.meta.hot', 'hot').replace('import.meta.url', '""'))(
    undefined, accept, Model, class Store {}
  );

  expect(accept).not.toHaveBeenCalled();
});

describe('prebundle', () => {
  const dirs: string[] = [];

  function project(entries: string[], linked?: boolean) {
    const root = mkdtempSync(join(tmpdir(), 'expressive-vite-'));
    const source = join(root, linked ? 'packages' : 'node_modules', '@expressive/mvc');
    const exports = Object.fromEntries(entries.map((entry) => [entry ? `./${entry}` : '.', `./${entry || 'index'}.js`]));

    dirs.push(root);
    mkdirSync(source, { recursive: true });
    writeFileSync(join(source, 'package.json'), JSON.stringify({ name: '@expressive/mvc', exports }));
    for (const entry of entries) writeFileSync(join(source, `${entry || 'index'}.js`), '');

    if (linked) {
      mkdirSync(join(root, 'node_modules', '@expressive'), { recursive: true });
      symlinkSync(source, join(root, 'node_modules', '@expressive/mvc'), 'junction');
    }

    return root;
  }

  function include(root: string) {
    return (expressive().config as Function)({ root }).optimizeDeps.include;
  }

  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('will prebundle the installed modules it injects', () => {
    expect(include(project(['', 'hot']))).toEqual(['@expressive/mvc', '@expressive/mvc/hot']);
  });

  it('will not prebundle a linked module', () => {
    expect(include(project(['', 'hot'], true))).toEqual([]);
  });

  it('will not prebundle a missing module', () => {
    expect(include(project(['hot']))).toEqual(['@expressive/mvc/hot']);
  });

  function resolved(root: string, include?: string[]) {
    const config = { root, optimizeDeps: { include } };
    (expressive().configResolved as Function)(config);
    return config.optimizeDeps.include;
  }

  it('will keep a linked package out of a prebundle another plugin asked for', () => {
    const asked = ['@expressive/mvc', '@expressive/react/jsx-dev-runtime', 'react'];

    expect(resolved(project(['', 'hot']), asked)).toEqual(['@expressive/mvc', 'react']);
    expect(resolved(project(['', 'hot'], true), asked)).toEqual(['react']);
    expect(resolved(project(['', 'hot']), ['@expressive/mvc > dep', '@expressive/none > dep'])).toEqual(['@expressive/mvc > dep']);
    expect(resolved(project(['']))).toBeUndefined();
  });

  it('will resolve from the working directory, or a root relative to it', () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(project(['', 'hot']));

    expect((expressive().config as Function)({}).optimizeDeps.include).toEqual(['@expressive/mvc', '@expressive/mvc/hot']);
    expect(include('.')).toEqual(['@expressive/mvc', '@expressive/mvc/hot']);
    cwd.mockRestore();
  });
});

it.each([
  ['will skip a non-script module', 'class A {}', '/src/app.css'],
  ['will skip the mvc runtime itself', 'class A {}', '/mvc/src/model.js'],
  ['will skip a dependency', 'class A {}', '/node_modules/lib/index.js'],
  ['will skip a module without classes', 'export const title = "no class";', undefined],
  ['will skip a module mentioning class without declaring one', 'export const className = "a";', undefined]
])('%s', async (_, code, id) => {
  expect(await transform(code, id)).toBeUndefined();
});

it('will transform without a resolved runtime', async () => {
  expect(await transform('class A {}', '/src/app.js', null)).toBeDefined();
});

it('will resolve the runtime once', async () => {
  const resolve = vi.fn(async () => ({ id: '/mvc/src/hot.js' }));
  const hook = expressive().transform as Function;
  const context = { parse: parseAst, resolve };

  await hook.call(context, 'class A {}', '/src/a.js');
  await hook.call(context, 'class B {}', '/src/b.js');

  expect(resolve).toHaveBeenCalledTimes(1);
});

it('will name a module by its path from the project root', async () => {
  const plugin = expressive();
  const context = { parse: parseAst, resolve: async () => null };

  (plugin.configResolved as Function)({ root: '/project', optimizeDeps: {} });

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

describe('exports', () => {
  const exports = async (code: string) =>
    (await inject(`class Store {}\n${code}`)).match(/const __exports = \{ (.*) \};/)![1];

  it.each([
    ['will record declarations', 'export function helper() {}\nexport let a = 1, [b] = [2];', '"helper": helper, "a": a'],
    ['will record specifiers by local name', 'export { Store as Model, Store as "with-dash" };', '"Model": Store, "with-dash": Store'],
    ['will ignore re-exports', "export { other } from './other';\nexport { Store };", '"Store": Store'],
    ['will record a default function', 'export default function App() {}', '"default": App'],
    ['will record a default specifier', 'export { Store as default };', '"default": Store'],
    ['will record a default snapshot by local name', 'export default Store;', '"default": Store'],
    ['will record an unnamed default function', 'export default function () {}', '"default": __expressive_default'],
    ['will record an unnamed default class', 'export default class {}', '"default": __expressive_default'],
    ['will record a default expression', 'export default { a: 1 };', '"default": __expressive_default']
  ])('%s', async (_, code, expected) => {
    expect(await exports(code)).toBe(expected);
  });
});

describe('update', () => {
  class Store extends Model {}
  class Plain {}
  const App = () => null;
  const source = 'export class Store {}\nclass Local {}\nclass Plain {}\nexport const App = () => null;\nexport let value = 1;';
  const locals = { Store, Local: Store, Plain, App, value: 1 };

  it('will remember classes on first run', async () => {
    const { hot, location } = await run(source, { locals });

    expect(hot.data.expressive).toEqual({ Store, Local: Store, Plain });
    expect(location.reload).not.toHaveBeenCalled();
  });

  it('will keep patched classes', async () => {
    const { hot, location } = await run(source, {
      locals: { Store: class Store extends Model {}, Local: Store, Plain, App, value: 1 },
      replace: { Store },
      before: { Store, Local: Store, Plain: class Plain {} }
    });

    expect(location.reload).not.toHaveBeenCalled();
    expect(hot.invalidate).not.toHaveBeenCalled();
  });

  it('will not let an older module run after a newer one undo it', async () => {
    const data = {};
    const Older = class Store extends Model {};

    await run(source, { locals, data, at: 2 });
    const { accept, taken, location } = await run(source, { locals: { ...locals, Store: Older }, data, at: 1 });

    expect(accept).not.toHaveBeenCalled();
    expect(taken).toMatchObject({ Store, Local: Store, Plain });
    expect(location.reload).not.toHaveBeenCalled();

    expect((await run(source, { locals, data, at: 3 })).accept).toHaveBeenCalled();
  });

  it('will announce and reload for a class it could not patch', async () => {
    const announce = vi.fn();
    class Local extends Model {}

    addEventListener('expressive:reload', announce);

    const { location } = await run(source, {
      locals: { Store, Local, Plain, App, value: 1 },
      before: { Store, Local: class Local extends Model {}, Plain }
    });

    removeEventListener('expressive:reload', announce);

    expect(location.reload).toHaveBeenCalledTimes(1);
    expect(announce.mock.calls[0][0].detail).toEqual({ module: '/src/app.js', class: 'Local', reason: 'class changed shape' });
  });

  it('will reload though the module names its own globals', async () => {
    class Local extends Model {}
    const names = ['URL', 'Number', 'Object', 'console', 'sessionStorage', 'dispatchEvent', 'CustomEvent', 'location'];
    const shadows = Object.fromEntries(names.map((name) => [name, 'mine']));

    const { location } = await run(source, {
      locals: { Store, Local, Plain, App, value: 1, ...shadows },
      before: { Store, Local: class Local extends Model {}, Plain }
    });

    expect(location.reload).toHaveBeenCalledTimes(1);
  });

  it('will leave a class it could not patch to the host on the server', async () => {
    const announce = vi.fn();

    addEventListener('expressive:reload', announce);

    const { hot } = await run(source, {
      locals: { Store, Local: class Local extends Model {}, Plain, App, value: 1 },
      before: { Store, Local: Store, Plain },
      ssr: true
    });

    removeEventListener('expressive:reload', announce);

    expect(hot.invalidate).not.toHaveBeenCalled();
    expect(announce).not.toHaveBeenCalled();
  });

  it('will keep browser-only code out of the server', async () => {
    const code = await inject('export class Vault { #key = 1; }', true);

    expect(code).not.toMatch(/sessionStorage|location|dispatchEvent|invalidate\(\)/);
  });

  it('will ignore a class no longer declared', async () => {
    const { location } = await run('class Store {}', { locals: { Store }, before: { Store, Gone: Store } });

    expect(location.reload).not.toHaveBeenCalled();
  });

  it.each([
    ['will pass without next exports', undefined],
    ['will leave a changed Model class to the reload', { Store: class Store extends Model {}, App, value: 1 }],
    ['will pass a changed component', { Store, App: () => null, value: 1 }]
  ])('%s', async (_, next) => {
    const { hot } = await run(source, { locals });

    hot.accept.mock.calls[0][0](next);

    expect(hot.invalidate).not.toHaveBeenCalled();
  });

  it('will compare an update with the last one, though the module ran before it', async () => {
    const { hot } = await run(source, { locals });
    const [[apply]] = hot.accept.mock.calls;

    apply({ ...locals, value: 2 });
    apply({ ...locals, value: 2 });
    expect(hot.invalidate).toHaveBeenCalledTimes(1);

    apply({ ...locals, value: 1 });
    expect(hot.invalidate).toHaveBeenCalledTimes(2);
  });

  it.each([false, true])('will invalidate importers of another changed export (ssr: %s)', async (ssr) => {
    const { hot } = await run(source, { locals, ssr });

    hot.accept.mock.calls[0][0]({ Store, App, value: 2 });

    expect(hot.invalidate).toHaveBeenCalledWith('"value" export cannot be hot-patched.');
  });
});

describe('unnamed default', () => {
  it.each([
    ['a class', 'export default class extends A {}', 'export default class __expressive_default extends A {}'],
    ['a function', 'export default async function () {}', 'export default async function __expressive_default () {}'],
    ['an expression', 'export /* default */ default () => null;', 'const __expressive_default = () => null;'],
    ['an expression by a later export', 'export default () => null;', '\nexport { __expressive_default as default };']
  ])('will name %s', async (_, code, expected) => {
    expect((await transform(`class A {}\n${code}`))!.code).toContain(expected);
  });

  it('will patch a class', async () => {
    expect(await inject('export default class extends A {}')).toContain('__accept("/src/app.js", { default: __expressive_default })');
    expect(await inject('export default class extends A {}')).toContain('__expressive_default = __hot.default;');
  });
});

describe('replaced export', () => {
  class Store extends Model {}
  class Plain {}
  class Host {}
  Object.assign(Host.prototype, { isReactComponent: {} });
  const Page: unknown = () => null;
  const { Page: Edited }: Record<string, unknown> = { Page: () => 1 };
  const A = Store;
  const page = 'class A {}\nexport default () => null;';

  async function edit(from: string, before: Record<string, unknown>, to: string, after: Record<string, unknown>, value: unknown) {
    const plugin = expressive();
    const data = {};
    const { hot } = await run(from, { locals: before, data, plugin });

    await run(to, { locals: after, data, plugin });
    hot.accept.mock.calls[0][0]({ default: value });

    return hot.invalidate;
  }

  it.each([
    ['an unnamed function', page, { A, __expressive_default: Page }, page, () => 1],
    ['a default taking a name', page, { A, __expressive_default: Page }, 'class A {}\nexport default function Page() {}', Edited],
    ['a component replacing a class', 'export default class Page {}', { Page: Store }, 'export default function Page() {}', Page],
    ['a class the binding can not patch', 'class A {}\nexport default mixin();', { A, __expressive_default: Store }, 'class A {}\nexport default mixin();', class extends Model {}],
    ['a class which is not a Model', 'export default class Plain {}', { Plain }, 'export default class Plain {}', class Plain {}]
  ])('will invalidate importers for %s', async (_, from, before, to, value) => {
    const local = to.includes('Plain') ? 'Plain' : to.includes('Page') ? 'Page' : '__expressive_default';
    const invalidate = await edit(from, before, to, { A, [local]: value }, value);

    expect(invalidate).toHaveBeenCalledOnce();
    expect(invalidate).toHaveBeenCalledWith('"default" export cannot be hot-patched.');
  });

  it('will invalidate importers of an export the newer module did not have', async () => {
    const { hot } = await run(page, { locals: { A, __expressive_default: Page }, data: { expressive: {}, expressiveAt: 2, expressiveBound: {} }, at: 1 });

    hot.accept.mock.calls[0][0]({ default: Edited });

    expect(hot.invalidate).toHaveBeenCalledOnce();
  });

  it('will leave a React class to React Refresh', async () => {
    const source = 'export default class Host {}';
    const next = class Host {};

    Object.assign(next.prototype, { isReactComponent: {} });

    expect(await edit(source, { Host }, source, { Host: next }, next)).not.toHaveBeenCalled();
  });

  it('will bind a module whose class was removed', async () => {
    const plugin = expressive();

    await inject('class A {}', undefined, plugin);

    expect(await inject('export default 1;', undefined, plugin)).toContain('"default": __expressive_default');
  });
});

describe('private members', () => {
  class Vault extends Model {}
  const source = 'export class Vault { #key = 1; }\nclass Open {}';
  const flag = 'expressive:private:/src/app.js:Vault';
  const note =
    '[expressive] Vault (/src/app.js) declares #private members, so edits to its module will trigger a full reload. Use _ properties instead to keep HMR.';

  const degrade = (options: Partial<Run> = {}) =>
    run(source, { locals: { Vault, Open: Vault }, before: { Vault: class Vault extends Model {}, Open: Vault }, ...options });

  const load = () => run(source, { locals: { Vault, Open: Vault } });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('will note only classes declaring them', async () => {
    const code = await inject('class A { #a; }\nlet B = class { #b() {} };\nclass C { c = 1; }');

    expect(code).toContain('"A":"[expressive] A (/src/app.js)');
    expect(code).toContain('"B":"[expressive] B (/src/app.js)');
    expect(code).not.toContain('"C":"[expressive]');
  });

  it('will warn once, after the reload', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const announce = vi.fn();

    addEventListener('expressive:reload', announce);
    await degrade();
    removeEventListener('expressive:reload', announce);

    expect(announce.mock.calls[0][0].detail.reason).toBe('private members');
    expect(sessionStorage.getItem(flag)).toBe('due');
    expect(warn).not.toHaveBeenCalled();

    await load();

    expect(warn).toHaveBeenCalledWith(note);
    expect(sessionStorage.getItem(flag)).toBe('shown');

    await degrade();
    await load();

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('will warn right away without storage', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    vi.stubGlobal('sessionStorage', {
      getItem() {
        throw new Error('denied');
      }
    });

    await load();
    await degrade();

    expect(warn).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith(note);
  });

  it('will warn once on the server', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const data = {};

    await run(source, { locals: { Vault, Open: Vault }, ssr: true, data });
    await degrade({ ssr: true, data });
    const last = await degrade({ ssr: true, data });

    expect(warn).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith(note.replace('will trigger a full reload', 'replace it instead of patching'));
    expect(last.hot.invalidate).not.toHaveBeenCalled();
  });
});

describe('styled refresh', () => {
  const STYLED = `import { jsxDEV } from '@expressive/react/jsx-dev-runtime';`;
  const WRAPPER = `
function $RefreshReg$(type, id) { return register(type, '/src/app.jsx ' + id) }
function $RefreshSig$() { return signature() }`;

  function load(code: string) {
    const registered: [unknown, string][] = [];
    const signed: [unknown, string][] = [];
    const hosts = new Map<unknown, unknown>();
    const register = (type: unknown, id: string) => registered.push([type, id]);
    const signature = () => (type: unknown, key: string) => {
      if (typeof key == 'string') signed.push([type, key]);
      return type;
    };
    const body = code.replace(/^import .*$/gm, '') + '\nreturn { $RefreshReg$, $RefreshSig$ };';
    const refresh = new Function('register', 'signature', '__hosted', body)(register, signature, (type: unknown) => hosts.get(type));

    return { ...refresh, hosts, registered, signed };
  }

  it('will register and sign a host beside its component', async () => {
    const { code } = (await transform(STYLED + WRAPPER, '/src/app.jsx'))!;
    const module = load(code);
    const Button = () => null;
    const Plain = () => null;
    const host = () => null;

    module.hosts.set(Button, host);

    const sign = module.$RefreshSig$();
    sign(Button, 'useState{a}');
    sign();
    module.$RefreshSig$()(Plain, 'useRef{b}');
    module.$RefreshReg$(Button, 'Button');
    module.$RefreshReg$(Plain, 'Plain');

    expect(code).toContain(`import { hosted as __hosted } from '@expressive/react/jsx-dev-runtime';`);
    expect(module.signed).toEqual([[host, 'useState{a}'], [Button, 'useState{a}'], [Plain, 'useRef{b}']]);
    expect(module.registered).toEqual([
      [host, '/src/app.jsx Button%styled'],
      [Button, '/src/app.jsx Button'],
      [Plain, '/src/app.jsx Plain']
    ]);
  });

  it('will rewrite a module that also binds classes', async () => {
    const { code } = (await transform(STYLED + WRAPPER + '\nclass A {}', '/src/app.jsx'))!;

    expect(code).toContain('function __reg$(');
    expect(code).toContain('__accept("/src/app.jsx", { A })');
  });

  it('will rewrite a module mentioning class without declaring one', async () => {
    const { code } = (await transform(STYLED + WRAPPER + '\nexport const className = "a";', '/src/app.jsx'))!;

    expect(code).toContain('function __reg$(');
    expect(code).not.toContain('__accept(');
  });

  it('will rewrite the hot runtime itself without binding it', async () => {
    const { code } = (await transform(STYLED + WRAPPER + '\nclass A {}', '/mvc/src/hot.js'))!;

    expect(code).toContain('function __reg$(');
    expect(code).not.toContain('__accept(');
  });

  it('will warn once when refresh registration takes another form', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const hook = expressive().transform as Function;
    const other = STYLED + `\nwindow.$RefreshReg$ = () => {};`;
    const context = { parse: parseAst, resolve: async () => null };

    expect(await hook.call(context, other, '/src/a.jsx')).toBeUndefined();
    await hook.call(context, other, '/src/b.jsx');

    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it.each([
    ['without the styled runtime', WRAPPER, undefined],
    ['without refresh', STYLED, undefined],
    ['on the server', STYLED + WRAPPER, true]
  ])('will not rewrite a module %s', async (_, code, ssr) => {
    expect(await transform(code, '/src/app.jsx', undefined, ssr)).toBeUndefined();
  });
});
