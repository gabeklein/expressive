// @vitest-environment happy-dom

import { render } from '@expressive/dom';
import { renderToString } from '@expressive/dom/server';
import { afterEach, expect, it, vi } from 'vitest';

import { ThemeToggle } from '.';
import { RESTORE } from './scheme';

const root = document.documentElement;
const restore = () => new Function(RESTORE)();

afterEach(() => {
  localStorage.clear();
  root.style.colorScheme = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function computed(colorScheme: string) {
  vi.stubGlobal('getComputedStyle', () => ({ colorScheme }));
}

it('will restore the scheme picked, before the page shows', async () => {
  const { html } = await renderToString(<ThemeToggle />);

  expect(html).toContain(`<script>${RESTORE}</script>`);

  localStorage.setItem('theme', 'dark');
  restore();
  expect(root.style.colorScheme).toBe('dark');
});

it("will follow the system where the site sets no scheme, and the site's where it does", () => {
  localStorage.setItem('theme', 'system');
  computed('light');
  restore();
  expect(root.style.colorScheme).toBe('');

  computed('normal');
  restore();
  expect(root.style.colorScheme).toBe('light dark');
});

it('will switch from the scheme shown, and remember it', () => {
  const box = document.createElement('div');
  const unmount = render(<ThemeToggle />, box);
  const press = () => {
    box.querySelector('button')!.click();
    return root.style.colorScheme;
  };

  computed('dark');
  expect(press()).toBe('light');
  expect(localStorage.getItem('theme')).toBe('light');

  computed('light');
  expect(press()).toBe('dark');

  computed('light dark');
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  expect(press()).toBe('light');
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  expect(press()).toBe('dark');

  vi.stubGlobal('localStorage', {
    setItem() {
      throw new Error('blocked');
    }
  });
  computed('dark');
  expect(press()).toBe('light');
  vi.unstubAllGlobals();
  unmount();
});
