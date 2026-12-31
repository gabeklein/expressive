import { expect, it } from 'vitest';

import { config, NATIVE } from './settings';

it("will keep the app's settings out of the server's", () => {
  const settings = config({ id: 'com.example.app', port: 3000, nativescript: { ios: { id: 'com.example.ios' } } });

  expect(Object.entries(settings)).toEqual([['port', 3000]]);
  expect((settings as any)[NATIVE]).toEqual({ id: 'com.example.app', ios: { id: 'com.example.ios' } });
  expect(({ ...settings } as any)[NATIVE]).toBeDefined();
});
