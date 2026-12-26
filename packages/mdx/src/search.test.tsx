// @vitest-environment happy-dom

import { render } from '@expressive/dom';
import { Route } from '@expressive/dev';
import { Router } from '@expressive/router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Search } from '.';

vi.mock('virtual:expressive-mdx/documents', () => ({
  default: [
    { path: '/', passages: [{ id: '', heading: '', text: 'Welcome home' }] },
    {
      path: '/setup',
      passages: [
        {
          id: '',
          heading: '',
          text: 'Start with the package manager you have'
        },
        {
          id: 'install',
          heading: 'Install it',
          text: `${'Long before '.repeat(8)}the package is there`
        }
      ]
    },
    {
      path: '/tour',
      passages: [
        { id: '', heading: '', text: '' },
        { id: 'go', heading: 'Go', text: '' }
      ]
    },
    { path: '/withheld', passages: [{ id: '', heading: '', text: 'package' }] }
  ]
}));

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

let router: Router;
let unmount: () => void;

beforeEach(async () => {
  document.body.innerHTML = '<div></div>';

  class Site extends Route {
    protected Layout({ children }: any) {
      return (
        <>
          <Search />
          {children}
        </>
      );
    }
  }

  unmount = render(
    <Router url="/" is={(is) => void (router = is)}>
      <Site label="Home">
        <Route as={() => null} />
        <Route to="setup" label="Setup" as={() => null} />
        <Route to="tour" label="Grand Tour" as={() => null} />
        <Route to="missing" label="Missing" as={() => null} />
      </Site>
    </Router>,
    document.body.firstElementChild!
  );

  await settle();
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

const dialog = () => document.querySelector('dialog')!;
const input = () => document.querySelector('input')!;
const links = () =>
  [...dialog().querySelectorAll('a')].map(
    (a) => `${a.getAttribute('href')} ${a.textContent}`
  );
const key = (target: EventTarget, init: KeyboardEventInit) =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  );

async function type(query: string) {
  input().value = query;
  input().dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
}

it('will open by its button or shortcut, and close by either way out', async () => {
  document.querySelector('button')!.click();
  await settle();
  expect(dialog().open).toBe(true);

  key(window, { key: 'k', ctrlKey: true });
  await settle();
  expect(dialog().open).toBe(true);

  await type('package');
  [...dialog().querySelectorAll('button')].at(-1)!.click();
  await settle();
  expect(dialog().open).toBe(false);
  expect(input().value).toBe('');

  key(window, { key: 'k' });
  expect(dialog().open).toBe(false);
  expect(key(window, { key: 'k', metaKey: true })).toBe(false);
  expect(dialog().open).toBe(true);

  input().click();
  expect(dialog().open).toBe(true);
  dialog().click();
  expect(dialog().open).toBe(false);
});

it('will find the passages of listed pages holding every word, best first', async () => {
  key(window, { key: 'k', metaKey: true });
  await settle();

  await type('package');
  expect(links()).toEqual([
    '/setup Start with the package manager you have',
    expect.stringMatching(
      /^\/setup#install # Install it….*the package is there$/
    )
  ]);

  await type('INSTALL package');
  expect(links()).toHaveLength(1);

  await type('setup');
  expect(links()).toEqual(['/setup Start with the package manager you have']);

  await type('home');
  expect(links()).toEqual(['/ Welcome home']);

  await type('grand tour');
  expect(links()).toEqual(['/tour Grand Tour']);

  await type('go');
  expect(links()).toEqual(['/tour#go # Go']);

  await type('nothing');
  expect(dialog().textContent).toContain('No results found');

  await type(' ');
  expect(links()).toEqual([]);
});

it('will go to the first result on Enter, or one clicked, and close', async () => {
  key(window, { key: 'k', metaKey: true });
  await settle();
  key(input(), { key: 'Enter' });
  expect(dialog().open).toBe(true);

  await type('install');
  key(input(), { key: 'a' });
  expect(dialog().open).toBe(true);
  expect(key(input(), { key: 'Enter' })).toBe(false);
  await settle();
  expect(router.path + router.hash).toBe('/setup#install');
  expect(dialog().open).toBe(false);

  key(window, { key: 'k', metaKey: true });
  await type('home');
  dialog().querySelector('strong')!.click();
  expect(dialog().open).toBe(true);
  dialog().dispatchEvent(new Event('close'));
  await settle();
  expect(input().value).toBe('');
});

it('will name the shortcut of the platform', async () => {
  unmount();
  vi.stubGlobal('navigator', { platform: 'Win32' });
  document.body.innerHTML = '<div></div>';
  unmount = render(
    <Router url="/">
      <Route as={Search} />
    </Router>,
    document.body.firstElementChild!
  );
  await settle();
  expect(document.querySelector('kbd')!.textContent).toBe('Ctrl');
});

it('will move through results by arrow key, and keep Escape to itself', async () => {
  const outside = vi.fn();
  const press = (name: string) => key(document.activeElement!, { key: name });

  addEventListener('keydown', outside);
  key(window, { key: 'k', metaKey: true });
  await settle();
  await type('package');
  outside.mockClear();
  input().focus();

  const [first, second] = dialog().querySelectorAll('a');

  expect(press('ArrowDown')).toBe(false);
  expect(document.activeElement).toBe(first);
  press('ArrowDown');
  press('ArrowDown');
  expect(document.activeElement).toBe(second);
  expect(press('Enter')).toBe(true);
  press('ArrowUp');
  press('ArrowUp');
  expect(document.activeElement).toBe(input());

  key(dialog().querySelector('button')!, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(input());

  outside.mockClear();
  press('Escape');
  expect(outside).not.toHaveBeenCalled();
  removeEventListener('keydown', outside);
});
