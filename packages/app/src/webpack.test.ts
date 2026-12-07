import { join } from 'node:path';
import { expect, it, vi } from 'vitest';

import { expressive } from './webpack';

function configure(hmr?: boolean) {
  const calls: string[][] = [];
  const record = (key: string) => (...args: unknown[]) => (calls.push([key, ...args.map(String)]), rule);
  const rule: any = Object.fromEntries(['rule', 'test', 'enforce', 'use', 'loader'].map((key) => [key, record(key)]));
  const config = { resolve: { extensions: { prepend: record('prepend') } }, module: { ...rule, rules: { delete: record('delete') } } };
  const webpack = { chainWebpack: vi.fn((apply) => apply(config, { hmr })) };

  expressive(webpack);
  return calls;
}

it('will compile tsx', () => {
  expect(configure()).toEqual([
    ['prepend', '.tsx'],
    ['rule', 'ts'],
    ['test', String(/\.tsx?$/)]
  ]);
});

it('will swap blanket self-accept for the hot loader under hmr', () => {
  expect(configure(true).slice(3)).toEqual([
    ['delete', 'hmr-core'],
    ['rule', 'expressive-hot'],
    ['enforce', 'post'],
    ['test', String(/\.tsx?$/)],
    ['use', 'expressive-hot'],
    ['loader', join(__dirname, 'loader.cjs')]
  ]);
});
