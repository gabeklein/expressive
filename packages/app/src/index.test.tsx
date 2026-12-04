import { Application, GridLayout } from '@nativescript/core';
import { beforeEach, expect, it, vi } from 'vitest';

import { children } from '../test.setup';
let run: typeof import('.').run;

beforeEach(async () => {
  vi.resetModules();
  vi.mocked(Application.run).mockClear();
  delete (globalThis as any).__onLiveSyncCore;
  run = (await import('.')).run;
});

it('will start the app once with the node on a root layout', () => {
  const start = vi.mocked(Application.run);

  run(<label text="hello" />);
  run(<label text="again" />);

  expect(start).toHaveBeenCalledTimes(1);
  expect((globalThis as any).__onLiveSyncCore()).toBeUndefined();

  const root = (start.mock.calls[0][0] as { create(): GridLayout }).create();

  expect(root).toBeInstanceOf(GridLayout);
  expect(children(root)[0]).toMatchObject({ text: 'hello' });
});

it('will unmount the previous tree when the app recreates its root', () => {
  run(<label text="hello" />);

  const { create } = vi.mocked(Application.run).mock.calls[0][0] as { create(): GridLayout };
  const first = create();
  const second = create();

  expect(children(first)).toEqual([]);
  expect(children(second)[0]).toMatchObject({ text: 'hello' });
});

it('will leave live sync alone outside dev', () => {
  (globalThis as any).__DEV__ = false;

  try {
    run(<label />);
    expect((globalThis as any).__onLiveSyncCore).toBeUndefined();
  } finally {
    (globalThis as any).__DEV__ = true;
  }
});
