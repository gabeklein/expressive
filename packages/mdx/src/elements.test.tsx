// @vitest-environment happy-dom

import { evaluate } from '@mdx-js/mdx';
import { render } from '@expressive/dom';
import { renderToString } from '@expressive/dom/server';
import { Route } from '@expressive/dev';
import * as runtime from '@expressive/dev/jsx-runtime';
import { Router } from '@expressive/router';
import remarkGfm from 'remark-gfm';
import { expect, it } from 'vitest';

import { Prose, useMDXComponents } from '.';
import { remarkToc } from './toc';

async function show(source: string, Section = Prose, to = 'docs') {
  const { default: Body } = await evaluate(source, {
    ...runtime,
    useMDXComponents,
    remarkPlugins: [remarkGfm, remarkToc]
  } as any);
  const { html } = await renderToString(
    <Router url={`/${to}`}>
      <Section to={to}>
        <Route as={Body as any} />
      </Section>
    </Router>
  );

  return html.replace(/<!--.*?-->| class="[^"]*"/g, '');
}

it('will link each heading below the title to itself', async () => {
  const html = await show('# One\n\n## Two\n\n### Three\n\n#### Four');

  expect(html).toContain(`<h1 id="one">One</h1>`);
  expect(html).toContain(`<h2 id="two"><a href="#two">Two</a></h2>`);
  expect(html).toContain(`<h3 id="three"><a href="#three">Three</a></h3>`);
  expect(html).toContain(`<h4 id="four"><a href="#four">Four</a></h4>`);
});

it('will keep what markdown sets on an element', async () => {
  const html = await show(
    '3. three\n\n- [x] done\n\n> said\n\n---\n\n![alt](/a.png)\n\n| a |\n| -: |\n| 1 |'
  );

  expect(html).toContain(`<ol start="3">`);
  expect(html).toContain(`type="checkbox"`);
  expect(html).toContain('<blockquote>');
  expect(html).toContain('<hr>');
  expect(html).toContain(`<img src="/a.png" alt="alt">`);
  expect(html).toMatch(
    /<div><table>.*<th style="text-align: ?right;?">a<\/th>.*<td style="text-align: ?right;?">1<\/td>/s
  );
});

const inside = ['/docs', '/docs/x', '/docs/x#y', '/docs/x#v1.0', '/docs?q=1.5'];

it.each([
  ['docs', inside],
  [':lang', inside],
  ['', ['/', '/docsy', ...inside]]
])(
  'will keep a link inside a section at /%s in the app',
  async (to, expected) => {
    const all = [
      '/',
      '/docsy',
      '/docs',
      '/docs/x',
      '/docs/x#y',
      '/docs/x#v1.0',
      '/docs?q=1.5',
      '/docs/a.pdf',
      'x',
      '#x',
      undefined,
      '//a.dev',
      'https://a.dev'
    ];
    const { a: Anchor } = Prose.new() as {
      a: (props: { href?: string }) => any;
    };
    const root = document.createElement('div');
    const unmount = render(
      <Router url="/docs">
        <Prose to={to || '*'}>
          <Route
            to="*"
            as={() => all.map((href, i) => <Anchor key={i} href={href} />)}
          />
        </Prose>
      </Router>,
      root
    );
    const links = [...root.querySelectorAll('a')];
    const stays: Element[] = [];

    root.addEventListener('click', (event) => {
      if (event.defaultPrevented) stays.push(event.target as Element);
      event.preventDefault();
    });
    links.forEach((link) =>
      link.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true })
      )
    );

    expect(links).toHaveLength(all.length);
    expect(stays.map((link) => link.getAttribute('href'))).toEqual(expected);
    expect(
      links
        .filter((link) => link.target == '_blank')
        .map((link) => link.getAttribute('href'))
    ).toEqual(['//a.dev', 'https://a.dev']);
    unmount();
  }
);
