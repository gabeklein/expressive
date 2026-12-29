import { Application, GridLayout } from '@nativescript/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { children } from '../test.setup';

const LIVE = Symbol.for('@expressive/dev#live');
const configure = vi.hoisted(() => vi.fn());

vi.mock('@expressive/rpc', async (actual) => ({ ...(await actual<object>()), configure }));

let start: typeof import('./start').start;
let Router: typeof import('.').Router;

beforeEach(async () => {
  vi.resetModules();
  vi.mocked(Application.run).mockClear();
  configure.mockClear();
  vi.stubGlobal('__API_URL__', 'https://api.test');
  ({ start } = await import('./start'));
  ({ Router } = await import('.'));
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete (globalThis as Record<symbol, unknown>)[LIVE];
});

const create = () => (vi.mocked(Application.run).mock.calls[0][0] as { create(): GridLayout }).create();

it('will start the app once on a root layout', () => {
  start(() => <label text="hello" />);
  start(() => <label text="again" />);

  expect(Application.run).toHaveBeenCalledTimes(1);

  const root = create();

  expect(root).toBeInstanceOf(GridLayout);
  expect(children(root)[0]).toMatchObject({ text: 'hello' });
});

it('will unmount the previous tree when the app recreates its root', () => {
  start(() => <label text="hello" />);

  const first = create();
  const second = create();

  expect(children(first)).toEqual([]);
  expect(children(second)[0]).toMatchObject({ text: 'hello' });
});

it('will send calls to the address its build was given', () => {
  start(() => null);
  expect(configure.mock.calls).toEqual([[{ base: 'https://api.test' }]]);
});

it('will send calls to the dev server its modules load from', async () => {
  const { baseOf } = await import('./start');

  expect(baseOf('http://127.0.0.1:5173/src/start.ts', '')).toBe('http://127.0.0.1:5173');
  expect(baseOf('file:///app/bundle.mjs', 'https://api.test')).toBe('https://api.test');
});

it('will tell its page to calls made from it', async () => {
  const path = () => (globalThis as unknown as Record<symbol, () => string | undefined>)[LIVE]();

  start(() => <Router path="/order/7"><label /></Router>);
  expect(path()).toBeUndefined();

  create();
  expect(path()).toBe('/order/7');
});
