// @vitest-environment happy-dom

import { expect, it, vi } from 'vitest';

import { start } from './client';

it('will add the editor and its styles to the page', () => {
  Object.assign(document, { fonts: { ready: Promise.resolve() } });
  start({ on: vi.fn(), off: vi.fn(), send: vi.fn() });

  expect(document.head.textContent).toContain('[data-mdx-editor]');
  document.body.innerHTML = '';
});
