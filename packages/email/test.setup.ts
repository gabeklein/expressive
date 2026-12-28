import { afterEach, beforeEach, expect, vi } from 'vitest';

export const warned = vi.spyOn(console, 'warn');

beforeEach(() => {
  warned.mockReset();
});

afterEach(() => {
  expect(warned).not.toHaveBeenCalled();
});
