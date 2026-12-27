// @vitest-environment happy-dom

import { render } from '@expressive/dom';
import { afterEach, expect, it, vi } from 'vitest';

import { Code, Pre } from './code';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('will copy its text, and say so for a moment', async () => {
  vi.useFakeTimers();

  const writeText = vi.fn(async () => {});
  const root = document.createElement('div');
  const unmount = render(
    <Pre>
      <Code>const a = 1;</Code>
    </Pre>,
    root
  );
  const button = root.querySelector('button')!;
  const label = () => button.getAttribute('aria-label');

  vi.stubGlobal('navigator', { clipboard: { writeText } });
  await vi.advanceTimersByTimeAsync(0);
  button.click();
  await vi.advanceTimersByTimeAsync(10);

  expect(writeText).toHaveBeenCalledWith('const a = 1;');
  expect(label()).toBe('Copied');

  await vi.advanceTimersByTimeAsync(1500);
  expect(label()).toBe('Copy code');
  unmount();
});

it('will show its title', () => {
  const root = document.createElement('div');
  const unmount = render(<Pre data-title="app.ts">code</Pre>, root);

  expect(root.textContent).toBe('app.tscode');
  unmount();
});
