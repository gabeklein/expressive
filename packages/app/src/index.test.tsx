import { Application, GridLayout } from '@nativescript/core';
import { expect, it, vi } from 'vitest';

import { children } from '../test.setup';
import { run } from '.';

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
