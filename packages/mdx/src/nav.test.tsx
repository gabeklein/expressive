// @vitest-environment happy-dom

import { render } from '@expressive/dom';
import { renderToString } from '@expressive/dom/server';
import { Route } from '@expressive/dev';
import { Router } from '@expressive/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Fold, Pager, Sidebar, Toc } from './nav';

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

it('will fold on following a link in it', async () => {
  const root = document.createElement('div');
  const unmount = render(
    <Fold label="Contents">
      <a href="#a">A</a>
    </Fold>,
    root
  );
  const details = root.querySelector('details')!;

  details.open = true;
  root.querySelector<HTMLElement>('summary + div')!.click();
  expect(details.open).toBe(true);
  root.querySelector('a')!.click();
  expect(details.open).toBe(false);
  unmount();
});
