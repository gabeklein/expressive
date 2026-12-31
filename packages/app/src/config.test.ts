import { expect, it, vi } from 'vitest';

const base = vi.hoisted(() => vi.fn(() => ({ base: true, plugins: [{ name: 'nativescript' }] })));
const registerFrameworkFlavor = vi.hoisted(() => vi.fn());

vi.mock('@nativescript/vite/framework', () => ({ baseConfig: base, registerFrameworkFlavor }));

import config from './config';

it("will add the host and this package's plugins to NativeScript's config", async () => {
  const { plugins, ...rest } = await (config as Function)({ mode: 'development', command: 'serve' });

  expect(registerFrameworkFlavor).toHaveBeenCalledWith({ flavor: 'expressive' });
  expect(base).toHaveBeenCalledWith({ mode: 'development', flavor: 'expressive' });
  expect(rest).toEqual({ base: true });
  expect(plugins.flat(Infinity).map(({ name }: { name: string }) => name)).toEqual(['nativescript', '@expressive/app:bundle', 'expressive', '@expressive/app:native', '@expressive/app:hot', 'expressive:server-hot']);
});
