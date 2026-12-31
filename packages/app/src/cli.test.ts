import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { declared } from './declared';

const main = vi.hoisted(() => vi.fn((_meta: unknown, Type: unknown) => Type));
const runBuild = vi.hoisted(() => vi.fn(async (..._: unknown[]) => {}));

const run = vi.hoisted(() => vi.fn(async (..._: unknown[]) => {}));

vi.mock('./run', () => ({ run }));
vi.mock('@expressive/cli', async (actual) => ({ ...(await actual<object>()), main }));
vi.mock('../../dev/src/vite/build', () => ({ build: runBuild }));

let dir: string;

const manifest = (at: string, content: object) => writeFileSync(join(dir, at, 'package.json'), JSON.stringify(content));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'app-'));
  mkdirSync(join(dir, 'web/src'), { recursive: true });
  vi.spyOn(process, 'cwd').mockReturnValue(dir);
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

it('will build as the same expressive dev in a project that lists it', async () => {
  manifest('', { dependencies: { '@expressive/app': '*' } });

  const { command } = await import('@expressive/cli');
  const { default: Dev } = await import('./cli');

  expect(Dev).toBe((await import('@expressive/dev/command')).Dev);
  expect(main).toHaveBeenLastCalledWith(expect.objectContaining({ url: expect.stringMatching(/app\/src\/cli\.ts$/) }), Dev, { as: 'expressive', name: 'dev' });
  expect(await command(Dev)(['build'], { log: vi.fn(), error: vi.fn() })).toBe(0);
  expect(runBuild.mock.lastCall![2]).toMatchObject({ name: '@expressive/app' });
});

it('will start NativeScript for expressive dev, on the device named', async () => {
  manifest('', { dependencies: { '@expressive/app': '*' } });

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

it('will leave a web app in the same workspace to its own platform', async () => {
  vi.resetModules();
  manifest('', { dependencies: { '@expressive/web': '*' } });

  const { Dev } = await import('@expressive/dev/command');
  const claim = vi.spyOn(Dev, 'for');

  await import('./cli');
  expect(claim).not.toHaveBeenCalled();
});

it("will read the project's own package.json, from a folder below it", () => {
  manifest('', { devDependencies: { '@expressive/app': '*' } });
  expect(declared(join(dir, 'web/src'))).toBe(true);

  manifest('web', {});
  expect(declared(join(dir, 'web/src'))).toBe(false);
  expect(declared('/')).toBe(false);
});
