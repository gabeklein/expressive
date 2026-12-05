import { renderToString } from '@expressive/dom/server';
import { expect, it, vi } from 'vitest';
import { Component, Model, set } from '@expressive/mvc';

import { act, browserRouter, mockPromise, renderAct } from '../test.setup';
import { NavLinks } from './nav';
import { Route } from './route';

const router = browserRouter();

const current = (view: any) =>
  view.container.querySelector('a[aria-current="page"]')?.getAttribute('href');

const links = (view: any) =>
  Array.from(view.container.querySelectorAll('a')).map((a: any) => a.getAttribute('href'));

const page = (Nav: typeof NavLinks = NavLinks) => ({ children }: { children?: Component.Node }) => (
  <div>
    <span data-page />
    <Nav />
    {children}
  </div>
);

const Page = page();

it('will mirror the route tree, labelling by label then path', async () => {
  const view = await renderAct(
    <Route as={Page}>
      <Route to="a" label="Alpha" />
      <Route to="b" />
    </Route>
  );
  expect(links(view)).toEqual(['/a', '/b']);
  expect(view.container.textContent).toBe('Alpha/b');
});

it('will skip static redirect and none rows', async () => {
  const view = await renderAct(
    <Route as={Page}>
      <Route to="a" />
      <Route to="old" redirect="/a" />
      <Route none as={() => <div>fallback</div>} />
    </Route>
  );
  expect(links(view)).toEqual(['/a']);
});

it('will skip param and catch-all routes with their children', async () => {
  const view = await renderAct(
    <Route as={Page}>
      <Route to="blog" as={Page}>
        <Route to=":slug">
          <Route to="edit" />
        </Route>
      </Route>
      <Route to="users/:id" />
      <Route to="*" as={() => <div>missing</div>} />
    </Route>
  );
  expect(links(view)).toEqual(['/blog']);
});

it('will list a route guarded after mount as it rendered on the server', async () => {
  class Guarded extends Route {
    new() {
      this.redirect = () => undefined;
    }
  }

  const tree = (
    <Route as={Page}>
      <Route to="a" />
      <Guarded to="b" />
    </Route>
  );

  const server = document.createElement('div');
  server.innerHTML = (await renderToString(tree)).html;

  expect(links({ container: server })).toEqual(['/a', '/b']);
  expect(links(await renderAct(tree))).toEqual(['/a', '/b']);
});

it('will treat a headless scope as a section, not a link', async () => {
  const view = await renderAct(
    <Route as={Page}>
      <Route to="posts/*">
        <Route to="recent" />
      </Route>
    </Route>
  );
  expect(links(view)).toEqual(['/posts/recent']);
});

it('will mark the active link and update on navigation', async () => {
  router.current.goto('/a');

  const view = await renderAct(
    <Route as={Page}>
      <Route to="a" />
      <Route to="b" />
    </Route>
  );
  expect(current(view)).toBe('/a');

  await act(async () => router.current.goto('/b'));
  expect(current(view)).toBe('/b');
});

it('will pass route and meta to an overridden Item', async () => {
  class MyNav extends NavLinks {
    Item({ route, meta }: { route: NavLinks.Entry; meta: NavLinks.Entry['meta'] }) {
      return <a href={route.path} data-custom>{meta?.label ?? route.path}</a>;
    }
  }

  const view = await renderAct(
    <Route as={page(MyNav)}>
      <Route to="a" meta={{ label: 'Alpha' }} />
      <Route to="b" />
    </Route>
  );
  expect(links(view)).toEqual(['/a', '/b']);
  expect(view.container.querySelectorAll('a[data-custom]').length).toBe(2);
  expect(view.container.textContent).toBe('Alpha/b');
});

it('will render an anonymous group transparently', async () => {
  const view = await renderAct(
    <Route as={Page}>
      <Route>
        <Route to="a" />
        <Route to="b" />
      </Route>
    </Route>
  );
  expect(links(view)).toEqual(['/a', '/b']);
});

it('will wrap a group via an overridden Group slot', async () => {
  class Sectioned extends NavLinks {
    Group({ route, active, children }: { route: NavLinks.Entry; active: boolean; children?: Component.Node }) {
      return <section data-active={active}>{route.label}{children}</section>;
    }
  }

  router.current.goto('/docs/a');

  const view = await renderAct(
    <Route as={page(Sectioned)}>
      <Route to="docs" label="Docs">
        <Route to="a" />
      </Route>
      <Route to="b" />
    </Route>
  );
  const section = view.container.querySelector('section')!;

  expect(section.textContent).toBe('Docs/docs/a');
  expect(section.dataset.active).toBe('true');
  expect(links(view)).toEqual(['/docs/a', '/b']);

  await act(() => router.current.goto('/b'));
  expect(section.dataset.active).toBe('false');
});

it('will mark an anonymous group active while a route in it matches', async () => {
  class Sectioned extends NavLinks {
    Group({ active, children }: { active: boolean; children?: Component.Node }) {
      return <section data-active={active}>{children}</section>;
    }
  }

  router.current.goto('/a');

  const view = await renderAct(
    <Route as={page(Sectioned)}>
      <Route label="G">
        <Route to="a" />
      </Route>
      <Route label="H">
        <Route to="b" />
      </Route>
    </Route>
  );
  const [g, h] = view.container.querySelectorAll('section');

  expect([g.dataset.active, h.dataset.active]).toEqual(['true', 'false']);
});

it('will suspend the whole nav, not one row, when an Item suspends', async () => {
  const pending = mockPromise();
  let ready = false;
  pending.then(() => (ready = true));

  class MyNav extends NavLinks {
    Item({ route }: { route: NavLinks.Entry }) {
      if (route.path === '/b' && !ready) throw pending;
      return <a href={route.path}>{route.path}</a>;
    }
  }

  const view = await renderAct(
    <Route as={page(MyNav)}>
      <Route to="a" />
      <Route to="b" />
    </Route>
  );
  expect(links(view)).toEqual([]);
  expect(view.container.querySelector('[data-page]')).toBeTruthy();

  await act(async () => pending.resolve());
  expect(links(view)).toEqual(['/a', '/b']);
});

it('will show NavLinks fallback while an Item suspends', async () => {
  const pending = mockPromise();
  let ready = false;
  pending.then(() => (ready = true));

  class MyNav extends NavLinks {
    fallback = (<span data-pending />);

    Item({ route }: { route: NavLinks.Entry }) {
      if (!ready) throw pending;
      return <a href={route.path}>{route.path}</a>;
    }
  }

  const view = await renderAct(
    <Route as={page(MyNav)}>
      <Route to="a" />
    </Route>
  );
  expect(view.container.querySelector('[data-pending]')).toBeTruthy();

  await act(async () => pending.resolve());
  expect(view.container.querySelector('[data-pending]')).toBeNull();
  expect(links(view)).toEqual(['/a']);
});

it('will list routes declared after it in a single-pass render', async () => {
  const { html } = await renderToString(
    <Route as={Page}>
      <Route to="a" label="Alpha" />
      <Route to="b" />
    </Route>
  );

  expect(html).toContain('href="/a"');
  expect(html).toContain('href="/b"');
});

it('will mark a scope with a page active while a child matches', async () => {
  router.current.goto('/docs/a');

  const view = await renderAct(
    <Route as={Page}>
      <Route to="docs" as={({ children }: { children?: Component.Node }) => <>{children}</>}>
        <Route to="a" />
      </Route>
      <Route to="b" />
    </Route>
  );

  const marked = Array.from(view.container.querySelectorAll('a[aria-current="page"]')).map((a: any) => a.getAttribute('href'));

  expect(marked).toEqual(['/docs', '/docs/a']);
});

it('will list routes its own scope contributes in a single-pass render', async () => {
  class Docs extends Route {
    protected get children(): Component.Node {
      return <><Route to="intro" />{super.children}</>;
    }
  }

  const { html } = await renderToString(
    <Docs as={Page}>
      <Route to="api" />
    </Docs>
  );

  expect(html).toContain('href="/intro"');
  expect(html).toContain('href="/api"');
});

it('will list routes a nested scope contributes once it mounts', async () => {
  class Generated extends Route {
    protected get children(): Component.Node {
      return <>{super.children}<Route to="made" /></>;
    }
  }

  const tree = (
    <Route as={Page}>
      <Generated to="g">
        <Route to="declared" />
      </Generated>
    </Route>
  );

  expect((await renderToString(tree)).html).not.toContain('href="/g/made"');
  expect(links(await renderAct(tree))).toEqual(['/g/declared', '/g/made']);
});

it('will re-render only the rows whose match changes on navigation', async () => {
  const renders: string[] = [];

  class Counted extends NavLinks {
    Item({ route, active }: { route: NavLinks.Entry; active: boolean }) {
      renders.push(route.path);
      return <a href={route.path} aria-current={active ? 'page' : undefined}>{route.path}</a>;
    }
  }

  router.current.goto('/a');

  await renderAct(
    <Route as={page(Counted)}>
      <Route to="a" />
      <Route to="b" />
      <Route to="c" />
      <Route to="d/*" />
    </Route>
  );

  renders.length = 0;
  await act(async () => router.current.goto('/b'));
  expect(renders.sort()).toEqual(['/a', '/b']);

  await act(async () => router.current.goto('/d/1'));
  renders.length = 0;
  await act(async () => router.current.goto('/d/2'));
  expect(renders).toEqual([]);
});

it('will link a scope that renders its own content, before and after mount', async () => {
  class Section extends Route {
    render() {
      return <section>{super.render()}</section>;
    }
  }

  const tree = (
    <Route as={Page}>
      <Route to="docs">
        <h1>Docs</h1>
        <Route to="a" />
      </Route>
      <Section to="guide">
        <Route to="b" />
      </Section>
    </Route>
  );

  const expected = ['/docs', '/docs/a', '/guide', '/guide/b'];
  const server = document.createElement('div');

  server.innerHTML = (await renderToString(tree)).html;

  expect(links({ container: server })).toEqual(expected);
  expect(links(await renderAct(tree))).toEqual(expected);
});

it('will read a Route subclass shape from its fields, not from runtime writes', async () => {
  const Layout = ({ children }: { children?: Component.Node }) => <>{children}</>;

  class Store extends Model {}

  const shared = Store.new();

  class Docs extends Route {
    to = 'docs';
    label = set('Docs');
    as = Layout;
    store = new Store();
    shared = shared;
  }

  class Folder extends Route {
    to = 'f';

    new() {
      this.as = Layout;
    }
  }

  class Home extends Route {
    render() {
      return <p>home</p>;
    }
  }

  class Section extends Route {}

  const tree = (
    <Route as={Page}>
      <Home />
      <Docs>
        <Route to="a" />
      </Docs>
      <Folder>
        <Route to="x" />
      </Folder>
      <Section>
        <Route to="s" />
      </Section>
    </Route>
  );

  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const server = document.createElement('div');
  server.innerHTML = (await renderToString(tree)).html;
  const expected = ['/', '/docs', '/docs/a', '/f/x', '/s'];

  expect(links({ container: server })).toEqual(expected);
  expect(server.querySelectorAll('a')[1].textContent).toBe('/docs');
  expect(links(await renderAct(tree))).toEqual(expected);
  expect(warn).not.toBeCalled();
  expect(shared.get(null)).toBe(false);
  warn.mockRestore();
});

it('will list a route with a computed to at its base before mount', async () => {
  class Lazy extends Route {
    to = set(() => 'lazy');
  }

  const { html } = await renderToString(
    <Route as={Page}>
      <Lazy />
    </Route>
  );
  const server = document.createElement('div');
  server.innerHTML = html;

  expect(links({ container: server })).toEqual(['/']);
});

it('will render the same nav in a single pass as after mount', async () => {
  router.current.goto('/docs/a');

  const tree = (
    <Route as={Page}>
      <>
        <Route to="docs" label="Docs" as={({ children }: { children?: Component.Node }) => <>{children}</>}>
          <Route to="a" label="A" />
          <Route to="old" redirect={() => undefined} />
        </Route>
      </>
      <Route to="api">
        <Route to="model" />
      </Route>
      <Route none as={() => null} />
    </Route>
  );

  const nav = (root: Element) => root.querySelector('ul')!.outerHTML.replace(/<!--[^>]*-->/g, '');
  const server = document.createElement('div');

  server.innerHTML = (await renderToString(tree)).html;

  expect(nav((await renderAct(tree)).container)).toBe(nav(server));
  expect(links({ container: server })).toEqual(['/docs', '/docs/a', '/docs/old', '/api/model']);
  expect(server.querySelector('a[aria-current="page"]')!.getAttribute('href')).toBe('/docs');
});

it('will follow routes added and removed after mount', async () => {
  let tree!: Tree;

  class Tree extends Component {
    extra = true;

    new() {
      tree = this;
    }

    render() {
      return (
        <Route as={Page}>
          <Route to="a" />
          {this.extra && <Route to="b" />}
        </Route>
      );
    }
  }

  const view = await renderAct(<Tree />);
  expect(links(view)).toEqual(['/a', '/b']);

  await act(() => (tree.extra = false));
  expect(links(view)).toEqual(['/a']);

  await act(() => (tree.extra = true));
  expect(links(view)).toEqual(['/a', '/b']);
});

it('will list a Route subclass declared with props in a single pass', async () => {
  class Host extends Route {}

  const { html } = await renderToString(
    <Host as={Page}>
      <Host as={() => <p>home</p>} label="Home" />
      <Host to="guide" label="Guide">
        <Host as={() => <p>guide</p>} label="Guide" />
        <Host to="install" as={() => <p>install</p>} />
      </Host>
    </Host>
  );
  const server = document.createElement('div');

  server.innerHTML = html;

  expect(links({ container: server })).toEqual(['/', '/guide', '/guide/install']);
});
