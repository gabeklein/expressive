// @vitest-environment happy-dom

import { render } from '@expressive/dom';
import { NotFound, Route } from '@expressive/dev';
import { Router } from '@expressive/router';
import { beforeEach, expect, it, vi } from 'vitest';

import { Compiled, Docs } from '.';

const settle = () => new Promise((resolve) => setTimeout(resolve, 40));
const Setup = () => (
  <Compiled
    file="app/(docs)/set up.mdx"
    toc={[{ depth: 2, id: 'one', title: 'One' }]}>
    <h2 id="one">One</h2>
  </Compiled>
);
const Plain = () => <p>plain</p>;

class Site extends Docs {
  label = 'Site';
  site = 'Site';
}

beforeEach(() => {
  document.head.innerHTML = document.body.innerHTML = '';
  vi.stubGlobal('scrollTo', () => {});
});

async function visit(url: string, Section: typeof Docs = Site) {
  let router!: Router;

  document.body.append(document.createElement('div'));

  const unmount = render(
    <Router url={url} is={(is) => void (router = is)}>
      <Section to="docs">
        <Route as={Plain} />
        <Route
          to="setup"
          label="Setup"
          meta={{ description: 'Start' }}
          as={Setup}
        />
        <Route to="bare" as={Plain} />
        <Route
          none
          as={() => {
            throw new NotFound();
          }}
        />
      </Section>
    </Router>,
    document.body.firstElementChild!
  );

  await settle();
  return { router, unmount };
}

it('will title the page and frame it with its pages and contents', async () => {
  const { router, unmount } = await visit('/docs/setup');
  const text = (selector: string) =>
    [...document.querySelectorAll(selector)].map((each) => each.textContent);

  expect(document.title).toBe('Setup - Site');
  expect(document.head.querySelector('meta')!.getAttribute('content')).toBe(
    'Start'
  );
  expect(text('article h1')).toEqual(['Setup']);
  expect(text(`[aria-label="Pages"] a`)).toEqual([
    'Site',
    'Setup',
    '/docs/bare'
  ]);
  expect(text(`[aria-label="On this page"] a`)).toEqual(['One', 'One']);

  router.go('/docs');
  await vi.waitFor(() => {
    expect(document.title).toBe('Site');
    expect(text(`[aria-label="On this page"]`)).toEqual([]);
  });

  router.go('/docs/bare');
  await settle();
  expect(document.title).toBe('Site');

  router.go('/docs/nowhere');
  await vi.waitFor(() => {
    expect(document.title).toBe('Not found - Site');
    expect(text('article')[0]).toContain('Page not found');
  });
  unmount();
});

it("will keep its pieces for a Layout of one's own", async () => {
  class Bare extends Site {
    protected Layout({ children }: { children?: any }) {
      const { Article, Nav, Pager } = this;

      return (
        <main>
          <Nav />
          <Article>{children}</Article>
          <Pager />
        </main>
      );
    }
  }

  const { unmount } = await visit('/docs/setup', Bare);
  const links = (selector: string) =>
    [...document.querySelectorAll(`main > ${selector} a`)].map((each) =>
      each.getAttribute('href')
    );

  expect(document.querySelector('aside')).toBeNull();
  expect(
    document.querySelectorAll('main a[aria-current]').length
  ).toBeGreaterThan(0);
  expect(links(`[aria-label="Previous and next page"]`)).toEqual([
    '/docs',
    '/docs/bare'
  ]);
  unmount();
});

it('will leave out a piece that renders nothing', async () => {
  class Quiet extends Site {
    protected Pager() {
      return null;
    }
  }

  const { unmount } = await visit('/docs/setup', Quiet);

  expect(
    document.querySelector(`[aria-label="Previous and next page"]`)
  ).toBeNull();
  expect(document.querySelector('article')).not.toBeNull();
  unmount();
});

it('will title a page alone without a site', async () => {
  const { unmount } = await visit('/docs/setup', Docs);

  expect(document.title).toBe('Setup');
  unmount();
});

it('will open the menu, closed by Escape, the page behind or another page', async () => {
  const { router, unmount } = await visit('/docs');
  const button = document.querySelector<HTMLElement>(`[aria-label="Menu"]`)!;
  const open = () => button.getAttribute('aria-expanded') == 'true';
  const press = async () => {
    button.click();
    await settle();
    expect(open()).toBe(true);
  };

  await press();
  dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
  await settle();
  expect(open()).toBe(true);

  dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await settle();
  expect(open()).toBe(false);

  await press();
  (
    document.querySelector('aside')!.previousElementSibling as HTMLElement
  ).click();
  await settle();
  expect(open()).toBe(false);

  await press();
  router.go('/docs/setup');
  await settle();
  expect(open()).toBe(false);
  unmount();
});

it('will link to where the page shown is edited, given where that is', async () => {
  class Edited extends Site {
    edit = 'https://acme.dev/edit/main';
  }

  const { router, unmount } = await visit('/docs/setup', Edited);
  const link = () =>
    document.querySelector('a[href^=https]')?.getAttribute('href');

  expect(link()).toBe('https://acme.dev/edit/main/app/(docs)/set%20up.mdx');
  router.go('/docs/bare');
  await settle();
  expect(link()).toBeUndefined();
  unmount();
});

it('will hide its sidebar and bring it back', async () => {
  const { unmount } = await visit('/docs/setup');
  const button = () =>
    document.querySelector<HTMLElement>('aside [aria-expanded]')!;

  expect(button().getAttribute('aria-label')).toBe('Hide sidebar');
  button().click();
  await settle();
  expect(button().getAttribute('aria-label')).toBe('Show sidebar');
  expect(document.querySelector('[data-folded]')).toBe(button());
  unmount();
});

it("will place a section's id where it starts, apart from the heading that stays in view", async () => {
  const { unmount } = await visit(
    '/docs/section',
    class extends Site {
      protected Default() {
        const { h2: Section } = this as Record<string, any>;
        return <Section id="one">One</Section>;
      }
    }
  );

  expect(document.getElementById('one')!.nextElementSibling!.outerHTML).toMatch(
    /^<h2.*href="#one".*One/
  );
  unmount();
});
