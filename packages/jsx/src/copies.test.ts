import { describe, expect, it, vi } from 'vitest';

import { mockError } from '../test.setup';

const error = mockError();
const COPIES = Symbol.for('@expressive/jsx');

async function fresh(query = '') {
  vi.resetModules();
  return vi.importActual<typeof import('./copies')>('./copies' + query);
}

describe('copies', () => {
  it('will not report the same module evaluated again', async () => {
    delete (globalThis as Record<symbol, unknown>)[COPIES];

    (await fresh()).announce();
    (await fresh()).announce();
    (await fresh('?v=2')).announce();

    expect((globalThis as Record<symbol, unknown>)[COPIES]).toEqual([expect.stringMatching(/copies\.ts$/)]);
    expect(error).not.toHaveBeenCalled();
  });

  it('will not report where errors carry no stack', async () => {
    delete (globalThis as Record<symbol, unknown>)[COPIES];

    const copies = [await fresh(), await fresh()];
    const stackless = vi.spyOn(globalThis, 'Error').mockImplementation(function () {
      return {} as Error;
    });

    copies.forEach((copy) => copy.announce());
    stackless.mockRestore();

    expect(error).not.toHaveBeenCalled();
  });

  it('will report a second copy once', async () => {
    (globalThis as Record<symbol, unknown>)[COPIES] = ['file:///elsewhere/jsx/dist/index.js'];

    const copy = await fresh();

    copy.announce();
    copy.announce();

    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0]).toContain('@expressive/jsx is loaded more than once');
  });
});
