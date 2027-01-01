// @vitest-environment happy-dom

import { render } from '@expressive/dom';
import { renderToString } from '@expressive/dom/server';
import { Route } from '@expressive/web';
import { Router } from '../test.router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Bar, Pager, Sidebar, Toc } from './nav';

const settle = () => new Promise((resolve) => setTimeout(resolve, 40));
const Body = () => <p>body</p>;

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

const site = (url: string, to: string, piece: any) => (
  <Router url={url}>
    <Route
      to={to}
      label="Home"
      as={({ children }: any) => (
        <>
          {piece}
          {children}
        </>
      )}>
      <Route as={Body} />
      <Route
        to="setup"
        label="Setup"
        meta={{ description: 'Start' }}
        as={Body}
      />
      <Route to="bare" as={Body} />
      <Route to="guides" label="Guides">
        <Route to=":id" label="Any" as={Body} />
        <Route to="old" redirect="../one" />
        <Route to="files/*" label="File" as={Body} />
        <Route to="one" label="One" as={Body} />
      </Route>
      <Route none as={Body} />
    </Route>
  </Router>
);

it('will list pages, mark the one shown and bring it into view, and fold a folder', async () => {
  const into = vi.fn();
  const root = document.createElement('div');

  Element.prototype.scrollIntoView = into;

  const unmount = render(site('/docs/guides/one', 'docs', <Sidebar />), root);

  await settle();
  expect(
    [...root.querySelectorAll('a')].map((link) => link.textContent)
  ).toEqual(['Home', 'Setup', '/docs/bare', 'One']);
  expect(root.querySelector('[aria-current]')!.textContent).toBe('One');
  expect(root.querySelector('details[open] summary')!.textContent).toBe(
    'Guides'
  );
  expect(into).toHaveBeenCalled();
  unmount();
});

it('will list pages below a page in its entry', async () => {
  const root = document.createElement('div');
  const unmount = render(
    <Router>
      <Route as={() => <Sidebar />}>
        <Route to="a" label="A" as={Body}>
          <Route to="b" label="B" as={Body} />
        </Route>
      </Route>
    </Router>,
    root
  );

  await settle();
  expect(root.querySelector('li li a')!.textContent).toBe('B');
  unmount();
});

describe('Pager', () => {
  const links = async (url: string, to = 'docs') => {
    const { html } = await renderToString(site(url, to, <Pager />));
    return [
      ...html
        .replace(/<!--.*?-->/g, '')
        .matchAll(/<a href="([^"]*)".*?<strong[^>]*>(.*?)<\/strong>/g)
    ].map(([, href, label]) => [href, label]);
  };

  it('will link the pages around this one, through folders', async () => {
    expect(await links('/docs')).toEqual([['/docs/setup', 'Setup']]);
    expect(await links('/docs/setup/')).toEqual([
      ['/docs', 'Home'],
      ['/docs/bare', '/docs/bare']
    ]);
    expect(await links('/docs/bare')).toEqual([
      ['/docs/setup', 'Setup'],
      ['/docs/guides/one', 'One']
    ]);
    expect(await links('/docs/guides/one')).toEqual([
      ['/docs/bare', '/docs/bare']
    ]);
  });

  it('will link around a page at the root', async () => {
    expect(await links('/', '*')).toEqual([['/setup', 'Setup']]);
    expect(await links('/setup', '*')).toEqual([
      ['/', 'Home'],
      ['/bare', '/bare']
    ]);
  });

  it('will link nothing from a page it does not list', async () => {
    expect(await links('/docs/lost')).toEqual([]);
  });
});

it('will mark the heading followed where the page ends too soon to reach it', async () => {
  const entries = [
    { depth: 2, id: 'a', title: 'A' },
    { depth: 2, id: 'b', title: 'B' },
    { depth: 2, id: 'c', title: 'C' }
  ];
  const root = document.createElement('div');
  const height = vi.spyOn(document.documentElement, 'scrollHeight', 'get');
  const tops: Record<string, number> = { a: 100, b: 300, c: 500 };

  document.body.innerHTML = `<h2 id="a"></h2><h2 id="b"></h2><h2 id="c"></h2>`;
  document.body.append(root);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      return { top: tops[this.id] } as DOMRect;
    }
  );
  height.mockReturnValue(9000);

  const unmount = render(<Toc entries={entries} />, root);
  const read = async () => {
    dispatchEvent(new Event('hashchange'));
    await settle();
    return root.querySelector('[aria-current]')!.textContent;
  };

  location.hash = '#b';
  expect(await read()).toBe('A');
  height.mockReturnValue(innerHeight);
  expect(await read()).toBe('B');
  tops.b = innerHeight + 1;
  expect(await read()).toBe('A');
  location.hash = '';
  expect(await read()).toBe('A');
  unmount();
});

it('will mark the heading being read, passing one that is not there', async () => {
  const entries = [
    { depth: 2, id: 'a', title: 'A' },
    { depth: 3, id: 'b', title: 'B' },
    { depth: 2, id: 'gone', title: 'Gone' }
  ];
  const root = document.createElement('div');
  const tops: Record<string, number> = { a: 300, b: 900 };

  document.body.innerHTML = `<h2 id="a"></h2><h3 id="b"></h3>`;
  document.body.append(root);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      return { top: tops[this.id] } as DOMRect;
    }
  );

  const unmount = render(<Toc entries={entries} />, root);
  const read = () => root.querySelector('[aria-current]')!.textContent;

  await settle();
  expect(read()).toBe('A');

  Object.assign(tops, { a: -400, b: 100 });
  dispatchEvent(new Event('scroll'));
  await settle();
  expect(read()).toBe('B');
  unmount();
});

describe('Bar', () => {
  const entries = [
    { depth: 3, id: 'early', title: 'Early' },
    { depth: 2, id: 'a', title: 'A' },
    { depth: 3, id: 'b', title: 'B' },
    { depth: 2, id: 'c', title: 'C' }
  ];

  async function show() {
    const root = document.createElement('div');
    const tops: Record<string, number> = { early: 90, a: 300, b: 600, c: 900 };

    document.body.innerHTML = entries
      .map(({ id }) => `<p id="${id}"></p>`)
      .join('');
    document.body.append(root);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        return { top: tops[this.id], bottom: 40 } as DOMRect;
      }
    );

    const unmount = render(<Bar entries={entries} />, root);
    const scroll = async (by: number) => {
      for (const id in tops) tops[id] -= by;
      dispatchEvent(new Event('scroll'));
      await settle();
    };

    await settle();
    return {
      details: root.querySelector('details')!,
      read: () => [
        root.querySelector('summary')!.textContent,
        root.querySelector('summary')!.getAttribute('aria-label'),
        root.querySelector('[aria-current]')!.textContent
      ],
      root,
      scroll,
      unmount
    };
  }

  it('will name the section whose heading has reached it', async () => {
    const { read, scroll, unmount } = await show();

    expect(read()).toEqual(['On this page', null, 'Early']);
    await scroll(30);
    expect(read()).toEqual(['On this page', null, 'Early']);
    await scroll(200);
    expect(read()).toEqual(['On this page', null, 'Early']);
    await scroll(5);
    expect(read()).toEqual(['A', 'On this page: A', 'A']);
    await scroll(300);
    expect(read()).toEqual(['A', 'On this page: A', 'B']);
    await scroll(300);
    expect(read()).toEqual(['C', 'On this page: C', 'C']);
    unmount();
  });

  it('will wait to be shown before it reads', () => {
    const bar = Bar.new({ entries });

    dispatchEvent(new Event('scroll'));
    expect(bar.reading).toBe('');
    bar.set(null);
  });

  it('will hand focus back on Escape, and close as focus leaves', async () => {
    const { details, root, unmount } = await show();
    const summary = root.querySelector('summary')!;
    const [first, second] = root.querySelectorAll('a');
    const leave = (relatedTarget: Element | null) =>
      first.dispatchEvent(
        new FocusEvent('focusout', { bubbles: true, relatedTarget })
      );

    details.open = true;
    first.focus();
    dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(summary);

    details.open = true;
    leave(second);
    leave(null);
    expect(details.open).toBe(true);
    leave(document.body);
    expect(details.open).toBe(false);
    unmount();
  });

  it('will close on following a link, a press elsewhere and Escape', async () => {
    const { details, root, unmount } = await show();
    const press = (target: Element) =>
      target.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    const type = (key: string) =>
      dispatchEvent(new KeyboardEvent('keydown', { key }));
    const body = root.querySelector<HTMLElement>('summary + div')!;

    details.open = true;
    body.click();
    press(body);
    type('a');
    expect(details.open).toBe(true);

    root.querySelector('a')!.click();
    expect(details.open).toBe(false);

    details.open = true;
    press(document.body);
    expect(details.open).toBe(false);

    details.open = true;
    type('Escape');
    expect(details.open).toBe(false);
    unmount();
  });
});
