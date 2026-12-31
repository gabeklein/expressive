import type { Platform } from '@expressive/dev/command';
import { expect, it, vi } from 'vitest';

const main = vi.hoisted(() => vi.fn((_meta: unknown, Type: unknown) => Type));
const runBuild = vi.hoisted(() => vi.fn(async (..._: unknown[]) => {}));

const run = vi.hoisted(() => vi.fn(async (..._: unknown[]) => {}));
const build = vi.hoisted(() => vi.fn(async (..._: unknown[]) => {}));
const ns = vi.hoisted(() => vi.fn(async (..._: unknown[]) => {}));

vi.mock('./run', () => ({ run, build, ns }));
vi.mock('@expressive/cli', async (actual) => ({ ...(await actual<object>()), main }));
vi.mock('../../dev/src/vite/build', () => ({ build: runBuild }));

it('will build as the same expressive dev', async () => {
  const { command } = await import('@expressive/cli');
  const { default: Dev } = await import('./cli');

  expect(Dev).toBe((await import('@expressive/dev/command')).Dev);
  expect(main).toHaveBeenLastCalledWith(expect.objectContaining({ url: expect.stringMatching(/app\/src\/cli\.ts$/) }), Dev, { as: 'expressive', name: 'dev' });
  expect(await command(Dev)(['build'], { log: vi.fn(), error: vi.fn() })).toBe(0);
  expect(runBuild.mock.lastCall![2]).toMatchObject({ name: '@expressive/app' });
});

it('will start NativeScript for expressive dev, on the device named', async () => {
  const { command } = await import('@expressive/cli');
  const dev = command((await import('./cli')).default);
  const out = { log: vi.fn(), error: vi.fn() };

  expect(await dev([], out)).toBe(0);
  expect(run).toHaveBeenLastCalledWith('ios', undefined);
  expect(await dev(['--device', 'android', '-p', '5180'], out)).toBe(0);
  expect(run).toHaveBeenLastCalledWith('android', 5180);

  run.mockClear();
  expect(await dev(['--device', 'tv'], out)).toBe(2);
  expect(await dev(['--no-inspect'], out)).toBe(1);
  expect(run).not.toHaveBeenCalled();
});

it('will build the app after the server for a device named', async () => {
  const { command } = await import('@expressive/cli');
  const dev = command((await import('./cli')).default);
  const out = { log: vi.fn(), error: vi.fn() };
  const built = () => (runBuild.mock.lastCall![2] as Platform).built!({} as never);

  expect(await dev(['build'], out)).toBe(0);
  await built();
  expect(build).not.toHaveBeenCalled();

  expect(await dev(['build', '--device', 'ios'], out)).toBe(0);
  await built();
  expect(build).toHaveBeenCalledExactlyOnceWith('ios');
});

it("will pass NativeScript's own commands through", async () => {
  const { command } = await import('@expressive/cli');
  const dev = command((await import('./cli')).default);

  expect(await dev(['ns', '--', 'build', 'ios', '--for-device'], { log: vi.fn(), error: vi.fn() })).toBe(0);
  expect(ns).toHaveBeenCalledExactlyOnceWith(['build', 'ios', '--for-device']);
  expect(run).not.toHaveBeenCalled();
});
