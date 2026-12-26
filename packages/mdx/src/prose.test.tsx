import { Component } from '@expressive/mvc';
import { renderToString } from '@expressive/dom/server';
import { Route } from '@expressive/dev';
import { Router } from '@expressive/router';
import { expect, it } from 'vitest';

import { Mdx, Prose } from '.';

const Body = () => <p>body</p>;

async function at(url: string, Section: typeof Prose) {
  const { css, html } = await renderToString(
    <Router url={url}>
      <Section to="blog">
        <Route
          to="post"
          label="Post"
          meta={{ description: 'About it' }}
          as={Body}
        />
        <Route to="bare" as={Body} />
      </Section>
    </Router>
  );

  return { css, html: html.replace(/<!--.*?-->| class="[^"]*"/g, '') };
}

it('will show a page under its title and description, if it has them', async () => {
  const { css, html } = await at('/blog/post', Prose);

  expect(html).toBe(
    '<main><article><h1>Post</h1><p>About it</p><p>body</p></article></main>'
  );
  expect(css).toContain('--mdx-ink');
  expect((await at('/blog/bare', Prose)).html).toBe(
    '<main><article><p>body</p></article></main>'
  );
});

it('will let a subclass replace the article, the layout and an element', async () => {
  class Blog extends Prose {
    h1 = (props: { children?: Component.Node }) => (
      <h1 id="own">{props.children}</h1>
    );
    protected Layout({ children }: { children?: Component.Node }) {
      const { Article } = this;
      return (
        <section>
          <Article>{children}</Article>
        </section>
      );
    }
  }

  class Bare extends Prose {
    protected Article({ children }: { children?: Component.Node }) {
      return children;
    }
  }

  expect((await at('/blog/post', Blog)).html).toBe(
    `<section><article><h1 id="own">Post</h1><p>About it</p><p>body</p></article></section>`
  );
  expect((await at('/blog/post', Bare)).html).toBe('<main><p>body</p></main>');
  expect(new Bare({})).toBeInstanceOf(Mdx);
});
