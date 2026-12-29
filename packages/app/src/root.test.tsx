import { GridLayout, type View } from '@nativescript/core';
import { afterEach, expect, it, vi } from 'vitest';

import { NotFound, Router } from '.';
import { children } from '../test.setup';
import { render, Root } from './client';

const LIVE = Symbol.for('@expressive/dev#live');

afterEach(() => {
  vi.restoreAllMocks();
  delete (globalThis as Record<symbol, unknown>)[LIVE];
});

const show = (page: () => unknown) => {
  const Page = page as () => null;
  const view = new GridLayout();
  const labels = (from: View = view): View[] => (from as GridLayout).getChildrenCount ? children(from).flatMap(labels) : [from];

  Object.assign(globalThis, { [LIVE]: () => '/' });
  render(<Router><Root><Page /></Root></Router>, view);

  return { text: () => labels().map((label) => (label as unknown as { text: string }).text), tap: () => (labels().at(-1) as unknown as { notify(name: string): void }).notify('tap') };
};

it('will show where nothing was found, with a way home', async () => {
  let router!: Router;
  const stop = Router.on({ setup(self) { router = self; } });
  const { text, tap } = show(() => {
    if (Router.get().path != '/') throw new NotFound();
    return <label text="home" />;
  });

  stop();
  await vi.waitFor(() => expect(text()).toEqual(['home']));
  router.go('/missing');
  await vi.waitFor(() => expect(text()).toEqual(['Not found', 'Home']));
  tap();
  await vi.waitFor(() => expect(router.path).toBe('/'));
});

it('will log an error nothing caught, name it in dev, and render again on retry', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const error = new Error('broke');
  let broken = true;

  const { text, tap } = show(() => {
    if (broken) throw error;
    return <label text="page" />;
  });

  await vi.waitFor(() => expect(text()).toEqual(['Something went wrong', 'broke', 'Try again']));
  expect(log.mock.calls).toEqual([[error]]);

  broken = false;
  tap();
  await vi.waitFor(() => expect(text()).toEqual(['page']));
});
