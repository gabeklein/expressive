import { afterEach, describe, expect, it, vi } from 'vitest';

import { bundle, native } from './native';

afterEach(() => vi.unstubAllEnvs());

type Options = { command?: 'serve' | 'build'; isSsrBuild?: boolean; bundled?: boolean; build?: object };

function setup({ command = 'serve', isSsrBuild = false, bundled = true, build }: Options = {}) {
  const plugin = native();
  const config = { plugins: [[bundled && bundle()], plugin], build };

  return { plugin, config, added: (plugin.config as Function)(config, { command, isSsrBuild }) };
}

const env = (consumer: string) => ({ environment: { config: { consumer } } });

describe('dev server', () => {
  it('will answer this machine alone, and no other origin', () => {
    vi.stubEnv('NS_HMR_HOST', undefined);
    for (const off of [undefined, '', '0', 'false', 'Off', ' no ']) {
      vi.stubEnv('NS_HMR_PREFER_LAN_HOST', off);
      expect(setup().added.server).toEqual({ host: '127.0.0.1', cors: false });
    }

    vi.stubEnv('NS_HMR_HOST', ' ');
    expect(setup().added.server).toEqual({ host: '127.0.0.1', cors: false });
  });

  it.each([
    ['NS_HMR_HOST', '192.168.1.2'],
    ['NS_HMR_PREFER_LAN_HOST', '1'],
    ['NS_HMR_PREFER_LAN_HOST', 'true'],
    ['NS_HMR_PREFER_LAN_HOST', 'yes']
  ])('will answer the network where %s is %s, still no other origin', (name, value) => {
    vi.stubEnv(name, value);
    expect(setup().added.server).toEqual({ host: true, cors: false });
  });

  it("will leave a server that isn't NativeScript's alone", () => {
    expect(setup({ bundled: false }).added).not.toHaveProperty('server');
    expect(setup({ command: 'build' }).added).not.toHaveProperty('server');
  });
});

describe('build', () => {
  it("will keep NativeScript's entry in its own build", () => {
    const { config, added } = setup({ command: 'build', build: { rolldownOptions: { input: 'main.tsx' } } });

    expect(config.build).toEqual({ rolldownOptions: { input: 'virtual:entry-with-polyfills' } });
    expect(added).not.toHaveProperty('build');
  });

  it('will take the address calls are sent to from API_URL', () => {
    vi.stubEnv('API_URL', undefined);
    expect(setup().added.define).toEqual({ __API_URL__: '""' });
    vi.stubEnv('API_URL', 'https://api.test');
    expect(setup().added.define).toEqual({ __API_URL__: '"https://api.test"' });
  });

  it('will write no client outside it, leaving NativeScript unread', () => {
    const { plugin, added } = setup({ command: 'build', bundled: false });
    const generate = (plugin.generateBundle as { handler: Function }).handler;
    const client = { 'main.js': {} };
    const server = { 'index.js': {} };

    expect(added.build.rolldownOptions.external[0].test('@nativescript/core')).toBe(true);
    generate.call(env('client'), {}, client);
    generate.call(env('server'), {}, server);
    expect(client).toEqual({});
    expect(server).toEqual({ 'index.js': {} });
    expect(setup({ command: 'build', bundled: false, isSsrBuild: true }).added).not.toHaveProperty('build');
  });

  it('will write the client inside it', () => {
    const { plugin } = setup({ command: 'build' });
    const client = { 'main.js': {} };

    (plugin.generateBundle as { handler: Function }).handler.call(env('client'), {}, client);
    expect(client).toEqual({ 'main.js': {} });
  });
});

it('will empty NativeScript where a module loads on the server', () => {
  const { plugin } = setup();
  const resolve = (id: string, consumer = 'server') => (plugin.resolveId as Function).call(env(consumer), id);
  const load = plugin.load as Function;

  for (const id of ['@nativescript/core', '@nativescript/core/ui', '/app/node_modules/@nativescript/core/index.js']) expect(load(resolve(id))).toBe('export {};');

  expect(resolve('@nativescript/core-extra')).toBeUndefined();
  expect(resolve('@nativescript/core', 'client')).toBeUndefined();
  expect(load('/app/main.ts')).toBeUndefined();
});

it('will have Vite resolve what it empties, not Node', () => {
  const names = (options: Options) => setup(options).added.resolve.alias.map(({ find, replacement }: { find: string; replacement: string }) => find == replacement && find);

  expect(names({ bundled: false })).toEqual(['@nativescript/core', '@expressive/app/nativescript']);
  expect(names({})).toEqual(['@expressive/app/nativescript']);
});

describe("NativeScript's build", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    ['build', { write: true, watch: null }, 1],
    ['build', { write: true, watch: {} }, 0],
    ['build', { write: false, watch: null }, 0],
    ['serve', { write: true, watch: null }, 0]
  ])('will end its process once done, unless it watches or is within the dev server: %s %o', (command, build, times) => {
    vi.useFakeTimers();

    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {}) as never);
    const plugin = bundle();

    (plugin.configResolved as Function)({ command, build });
    vi.advanceTimersByTime(5000);
    expect(exit).not.toHaveBeenCalled();

    (plugin.closeBundle as { handler: Function }).handler();
    vi.advanceTimersByTime(5000);
    expect(exit).toHaveBeenCalledTimes(times);
  });
});
