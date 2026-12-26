import { renderToString } from '@expressive/dom/server';
import { Router } from '@expressive/router';
import { expect, it } from 'vitest';

import { Prose, Theme } from '.';

it("will style a site's own piece, extended with names of its own", async () => {
  class Site extends Theme {
    readonly $glow = 'gold';
  }

  class Blog extends Prose {
    protected Layout() {
      return <footer>end</footer>;
    }
  }

  Site.use()(Blog, ($) => ({
    _Layout: { _footer: { color: $.soft, background: $.glow, edge: 'Top' } }
  }));

  const { css } = await renderToString(
    <Router url="/blog">
      <Blog to="blog" />
    </Router>
  );

  expect(css).toMatch(/color: ?var\(--mdx-soft\)/);
  expect(css).toMatch(/background: ?var\(--glow\)/);
  expect(css).toMatch(/border-top: ?1px solid var\(--mdx-line\)/);
  expect(css).toMatch(/--glow: ?gold/);
});
