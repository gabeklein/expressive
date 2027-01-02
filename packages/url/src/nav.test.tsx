import { renderToString } from '@expressive/dom/server';
import { expect, it } from 'vitest';
import { Component } from '@expressive/mvc';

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

it('will nest no empty list under a section with nothing to list, and name an unlabelled page at /', async () => {
  const view = await renderAct(
    <Route as={Page}>
      <Route as={() => <p>home</p>} />
      <Route to="blog" as={Page}>
        <Route to=":slug" />
        <Route to="tags">
          <Route to=":tag" />
        </Route>
      </Route>
    </Route>
  );

  const nav = view.container.querySelector('ul')!;

  expect(nav.querySelector('ul')).toBeNull();
  expect(Array.from(nav.querySelectorAll('a')).map((a: any) => a.textContent)).toEqual(['/', '/blog']);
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
  router.current.go('/a');

  const view = await renderAct(
    <Route as={Page}>
      <Route to="a" />
      <Route to="b" />
    </Route>
  );
  expect(current(view)).toBe('/a');

  await act(async () => router.current.go('/b'));
  expect(current(view)).toBe('/b');
});

it('will pass route and meta to an overridden Item', async () => {
  class MyNav extends NavLinks {
    Item({ path, meta }: { path: string; meta?: Record<string, any> }) {
      return <a href={path} data-custom>{meta?.label ?? path}</a>;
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

it('will list what is in an anonymous group', async () => {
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

it('will keep every entry of a list in an li, with what is below it', async () => {
  const view = await renderAct(
    <Route as={Page}>
      <Route to="a" as={Page}>
        <Route to="b" />
      </Route>
      <Route to="docs">
        <Route to="c" />
      </Route>
    </Route>
  );

  expect(view.container.querySelector('ul')!.innerHTML.replace(/ [\w-]+="[^"]*"|<!--.*?-->/g, '')).toBe(
    '<li><a>/a</a><ul><li><a>/a/b</a></li></ul></li><li><ul><li><a>/docs/c</a></li></ul></li>'
  );
});

it('will give an overridden Item the list of pages below it', async () => {
  class Nav extends NavLinks {
    Item({ path, children }: { path: string; children?: Component.Node }) {
      return <li data-nested={!!children}>{path}{children}</li>;
    }
  }

  const view = await renderAct(
    <Route as={page(Nav)}>
      <Route to="a" as={Page}>
        <Route to="b" />
      </Route>
    </Route>
  );
  const [a, b] = view.container.querySelectorAll('li');

  expect([a.dataset.nested, b.dataset.nested]).toEqual(['true', 'false']);
  expect(a.contains(b)).toBe(true);
});

it('will group, not link, a scope whose class is marked as only hosting its routes', async () => {
  class Host extends Route {
    render() {
      return super.render();
    }
  }

  Object.defineProperty(Host, Symbol.for('@expressive/router#hosts'), { value: true });

  class Folder extends Host {}

  const view = await renderAct(
    <Route as={Page}>
      <Folder to="docs" label="Docs">
        <Route to="a" />
      </Folder>
    </Route>
  );

  expect(links(view)).toEqual(['/docs/a']);
});

it('will wrap a group via an overridden Group slot', async () => {
  class Sectioned extends NavLinks {
    Group({ label, active, children }: { label?: string; active: boolean; children?: Component.Node }) {
      return <section data-active={active}>{label}{children}</section>;
    }
  }

  router.current.go('/docs/a');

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

  await act(() => router.current.go('/b'));
  expect(section.dataset.active).toBe('false');
});

it('will mark an anonymous group active while a route in it matches', async () => {
  class Sectioned extends NavLinks {
    Group({ active, children }: { active: boolean; children?: Component.Node }) {
      return <section data-active={active}>{children}</section>;
    }
  }

  router.current.go('/a');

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
    Item({ path }: { path: string }) {
      if (path === '/b' && !ready) throw pending;
      return <a href={path}>{path}</a>;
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

    Item({ path }: { path: string }) {
      if (!ready) throw pending;
      return <a href={path}>{path}</a>;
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
  router.current.go('/docs/a');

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
    Item({ path, active }: { path: string; active: boolean }) {
      renders.push(path);
      return <a href={path} aria-current={active ? 'page' : undefined}>{path}</a>;
    }
  }

  router.current.go('/a');

  await renderAct(
    <Route as={page(Counted)}>
      <Route to="a" />
      <Route to="b" />
      <Route to="c" />
      <Route to="d/*" />
    </Route>
  );

  renders.length = 0;
  await act(async () => router.current.go('/b'));
  expect(renders.sort()).toEqual(['/a', '/b']);

  await act(async () => router.current.go('/d/1'));
  renders.length = 0;
  await act(async () => router.current.go('/d/2'));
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

it('will read shape from JSX props and a render() override, not fields or runtime writes', async () => {
  const Layout = ({ children }: { children?: Component.Node }) => <>{children}</>;

  class Docs extends Route {
    as = Layout;
  }

  class Folder extends Route {
    new() {
      this.as = Layout;
    }
  }

  class Home extends Route {
    render() {
      return <p>home</p>;
    }
  }

  const tree = (
    <Route as={Page}>
      <Home />
      <Docs to="docs">
        <Route to="a" />
      </Docs>
      <Folder to="f">
        <Route to="x" />
      </Folder>
    </Route>
  );

  const server = document.createElement('div');
  server.innerHTML = (await renderToString(tree)).html;
  const expected = ['/', '/docs/a', '/f/x'];

  expect(links({ container: server })).toEqual(expected);
  expect(links(await renderAct(tree))).toEqual(expected);
});

it('will render the same nav in a single pass as after mount', async () => {
  router.current.go('/docs/a');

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

it('will show a label set on the class once the route mounts', async () => {
  class Docs extends Route {
    label = 'Docs';
  }

  const tree = (
    <Route as={Page}>
      <Docs to="docs" as={Page} />
    </Route>
  );

  const server = document.createElement('div');
  server.innerHTML = (await renderToString(tree)).html;

  expect(server.querySelector('a')!.textContent).toBe('/docs');
  expect((await renderAct(tree)).container.querySelector('a')!.textContent).toBe('Docs');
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

it('will list a section once when its page is a Route subclass', async () => {
  class Section extends Route {
    render() {
      return (
        <>
          <Route as={() => <p>index</p>} />
          {this.children}
        </>
      );
    }
  }

  class Docs extends Section {
    label = 'Docs';
    meta = { icon: 'book' };
  }

  class Nav extends NavLinks {
    Item({ path, label, meta, children }: Parameters<NavLinks['Item']>[0]) {
      return <li><a href={path}>{`${label} ${meta?.icon};`}</a>{children}</li>;
    }
  }

  const tree = (
    <Route as={page(Nav)}>
      <Route to="docs" as={Docs}>
        <Route as={() => null} />
        <Route to="guides" label="Guides" as={Section}>
          <Route to="intro" label="Intro" as={Section} />
        </Route>
      </Route>
    </Route>
  );

  const server = document.createElement('div');
  server.innerHTML = (await renderToString(tree)).html;

  await act(() => router.current.go('/docs/guides/intro'));
  const view = await renderAct(tree);

  expect(links({ container: server })).toEqual(['/docs', '/docs/guides', '/docs/guides/intro']);
  expect(links(view)).toEqual(['/docs', '/docs/guides', '/docs/guides/intro']);
  expect(view.container.querySelectorAll('ul ul ul')).toHaveLength(1);
  expect(view.container.querySelector('ul')!.textContent).toBe('Docs book;Guides undefined;Intro undefined;');
});

it('will list an index page its section already links only by a label of its own', async () => {
  const index = () => null;
  const view = await renderAct(
    <Route as={Page}>
      <Route as={index} label="Home" />
      <Route as={index} />
      <Route to="a" label="A" as={Page}>
        <Route as={index} label="A" />
        <Route to="b" />
      </Route>
      <Route to="c" label="C" as={index}>
        <Route as={index} label="Overview" />
        <Route label="Group">
          <Route to="d" />
        </Route>
      </Route>
      <Route to="e">
        <Route as={index} />
        <Route to="f" />
      </Route>
    </Route>
  );

  expect(Array.from(view.container.querySelectorAll('a')).map((a: any) => a.textContent)).toEqual(['Home', 'A', '/a/b', 'C', 'Overview', '/c/d', '/e', '/e/f']);
});

it('will follow a reorder of the declared routes, one added between them too', async () => {
  let docs!: Docs;

  class Docs extends Route {
    order = ['a', 'c'];

    new() {
      docs = this.is;
    }

    protected get children() {
      return this.order.map((to) => <Route key={to} to={to} as={() => <i>{to}</i>} />);
    }

    render() {
      return <Page>{this.children}</Page>;
    }
  }

  const view = await renderAct(<Docs />);
  expect(links(view)).toEqual(['/a', '/c']);

  await act(async () => { docs.order = ['a', 'b', 'c']; });
  expect(links(view)).toEqual(['/a', '/b', '/c']);

  await act(async () => { docs.order = ['c', 'b', 'a']; });
  expect(links(view)).toEqual(['/c', '/b', '/a']);
});

it('will list a section as the class framing it orders its routes', async () => {
  class Docs extends Route {
    protected get children() {
      return [...super.children as Component.Node[]].reverse();
    }

    render() {
      return <main>{this.children}</main>;
    }
  }

  let shown!: () => void;

  const Nav = () => {
    const { on } = Toggle.get();
    return on ? <NavLinks /> : null;
  };

  class Toggle extends Component {
    on = false;

    new() {
      shown = () => { this.on = true; };
    }
  }

  router.current.go('/docs/a');

  const view = await renderAct(
    <Route>
      <Toggle>
        <Nav />
        <Route to="docs" as={Docs}>
          <Route to="a" as={() => null} />
          <Route to="b" as={() => null} />
        </Route>
      </Toggle>
    </Route>
  );

  await act(async () => shown());
  expect(links(view)).toEqual(['/docs', '/docs/b', '/docs/a']);
});

it('will link pages below a param to its value in the URL', async () => {
  router.current.go('/shops/a%20b/orders');
  const view = await renderAct(
    <Route>
      <Route to="shops/:id" as={Page}>
        <Route as={() => <i />} label="Overview" />
        <Route to="orders" as={() => <i />} />
      </Route>
    </Route>
  );

  expect(links(view)).toEqual(['/shops/a%20b', '/shops/a%20b/orders']);
  expect(current(view)).toBe('/shops/a%20b/orders');

  await act(async () => void router.current.go('/shops/c'));
  expect(links(view)).toEqual(['/shops/c', '/shops/c/orders']);
  expect(current(view)).toBe('/shops/c');
});
