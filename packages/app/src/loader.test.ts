import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';

import { Model } from '@expressive/mvc';

import { mockWarn } from '../test.setup';

const APP = "import { jsx } from '@expressive/app/jsx-runtime';\n";
const root = mkdtempSync(join(tmpdir(), 'expressive-app-'));
const mvc = join(root, 'node_modules/@expressive/mvc');

mkdirSync(join(mvc, 'lib'), { recursive: true });
writeFileSync(join(mvc, 'package.json'), '{ "name": "@expressive/mvc", "main": "lib/index.js" }');
writeFileSync(join(mvc, 'lib/index.js'), '');

afterAll(() => rmSync(root, { recursive: true, force: true }));

let loader: typeof import('./loader').default;

beforeEach(async () => {
  vi.resetModules();
  loader = (await import('./loader')).default;
});

const warn = mockWarn();

function transform(source: string, file = join(root, 'app/app.js'), hot = true) {
  const callback = vi.fn();

  loader.call({ hot, rootContext: root, resourcePath: file, callback }, source, 'map');

  const [error, output, map] = callback.mock.calls[0];

  expect(error).toBe(null);
  expect(map).toBe('map');

  return output.slice(source.length) as string;
}

interface Run {
  locals: Record<string, unknown>;
  replace?: Record<string, unknown>;
  data?: Record<string, unknown>;
}

function run(source: string, { locals, replace = {}, data }: Run) {
  const output = transform(source);
  const body = output.replace(/^import .*$/gm, '');
  const disposed: Record<string, unknown> = {};
  const hot = {
    data,
    accept: vi.fn(),
    invalidate: vi.fn(),
    dispose: vi.fn((save: (data: object) => void) => save(disposed))
  };
  const accept = (_id: string, classes: Record<string, unknown>) => ({ ...classes, ...replace });
  const refresh = vi.fn();

  new Function('module', '__accept', '__Model', '__refresh', ...Object.keys(locals), body)(
    { hot }, accept, Model, refresh, ...Object.values(locals)
  );

  return { hot, disposed, refresh };
}

it('will pass through outside hot builds, installed code and its own packages', () => {
  const source = 'class A {}';

  expect(transform(source, join(root, 'app/app.js'), false)).toBe('');
  expect(transform(source, join(root, 'node_modules/lib/index.js'))).toBe('');
  expect(transform(source, join(mvc, 'lib/index.js'))).toBe('');
});

it('will pass through modules without classes or components', () => {
  expect(transform('export const a = 1; function lower() {}')).toBe('');
  expect(transform('function Upper() {} const Arrow = () => 1;')).toBe('');
});

it('will bind classes and components to hot patching', () => {
  const output = transform(`${APP}
class A {}
let B = class {};
const C = class {};
function View() {}
const Row = () => null;
const Box = function () {};
const lower = () => null;
const { D } = {};
export default class E {}
`);

  expect(output).toContain(`import { accept as __accept } from '@expressive/mvc/hot';`);
  expect(output).toContain(`import { hot as __refresh } from '@expressive/app/jsx-dev-runtime';`);
  expect(output).toContain('const __hot = __accept("/app/app.js", { A, B, E });');
  expect(output).toContain('__refresh("/app/app.js", { View, Row, Box });');
});

it('will omit what a module does not declare', () => {
  expect(transform('class A {}')).not.toContain('__refresh');
  expect(transform(`${APP}function View() {}`)).not.toContain('__accept');
});

it('will record exports by local binding', () => {
  const output = transform(`${APP}
class A {}
function View() {}
const [x] = [];
export { A as Alias, View as "quoted" };
export const one = 1, { two } = {};
export function Named() {}
export * from './other';
export { B } from './other';
export default () => null;
`);

  expect(output).toContain('const __exports = { "Alias": A, "quoted": View, "one": one, "Named": Named };');
});

it('will accept a first load', () => {
  class A extends Model {}

  const { hot, disposed } = run('class A {}', { locals: { A } });

  expect(hot.accept).toHaveBeenCalled();
  expect(hot.invalidate).not.toHaveBeenCalled();
  expect(disposed).toEqual({ classes: { A }, exports: {} });
});

it('will accept patched classes and refreshed components', () => {
  class A extends Model {}
  const View = () => null;

  const { hot } = run(`${APP}class A {}\nexport function View() {}`, {
    locals: { A, View },
    data: { classes: { A }, exports: { View: () => null } }
  });

  expect(hot.accept).toHaveBeenCalled();
  expect(hot.invalidate).not.toHaveBeenCalled();
});

it('will restart for a class it could not patch', () => {
  class A extends Model {}
  class Next extends Model {}

  const { hot } = run('class A {}', { locals: { A }, replace: { A: Next }, data: { classes: { A } } });

  expect(hot.invalidate).toHaveBeenCalled();
  expect(hot.accept).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalledWith('[expressive] "A" (/app/app.js) cannot be hot-patched; restarting.');
});

it('will ignore a changed class which is not a Model', () => {
  class A {}

  const { hot } = run('class A {}', { locals: { A }, replace: { A: class {} }, data: { classes: { A } } });

  expect(hot.accept).toHaveBeenCalled();
});

it('will explain a restart for private members', () => {
  class A extends Model {}

  run('class A { #secret; other }', { locals: { A }, replace: { A: class extends Model {} }, data: { classes: { A } } });

  expect(warn).toHaveBeenCalledWith(expect.stringContaining('[expressive] A (/app/app.js) declares #private members'));
});

it('will restart for a changed export it cannot patch', () => {
  class A extends Model {}

  const { hot } = run('class A {}\nexport const value = 2;', {
    locals: { A, value: 2 },
    data: { classes: { A }, exports: { value: 1 } }
  });

  expect(hot.invalidate).toHaveBeenCalled();
});
