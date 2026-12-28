// @vitest-environment happy-dom

import { evaluate } from '@mdx-js/mdx';
import { Component, Model } from '@expressive/mvc';
import { render } from '@expressive/dom';
import { renderToString } from '@expressive/dom/server';
import { NotFound, Route, Router as DevRouter } from '@expressive/web';
import { Router } from '../test.router';
import * as runtime from '@expressive/web/jsx-runtime';
import { describe, expect, it } from 'vitest';

import { Compiled, Mdx, useMDXComponents } from './mdx';
import { remarkToc } from './toc';

const SOURCE =
  '# Title\n\nSome *text* and <Card />.\n\n## Part one\n\n### Deep\n\n#### Deeper\n';

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

async function content(source = SOURCE) {
  return evaluate(source, {
    ...runtime,
    useMDXComponents,
    remarkPlugins: [remarkToc]
  } as any);
}

it('will render plain tags with no Mdx above', async () => {
  const { default: Body } = await content('# Title\n\nSome *text*.');
  const { html } = await renderToString(<Body />);

  expect(html).toContain(`<h1 id="title">Title</h1>`);
  expect(html).toContain('<em>text</em>');
});

it("will render through the nearest Mdx's components", async () => {
  const { default: Body } = await content();

  class Docs extends Mdx {
    h1 = (props: { children?: any }) => (
      <h1 className="big">{props.children}</h1>
    );
    Card = () => <aside>card</aside>;
  }

  const { html } = await renderToString(
    <Component for={Docs}>
      <Body />
    </Component>
  );

  expect(html).toContain(`<h1 class="big">Title</h1>`);
  expect(html).toContain('<aside>card</aside>');
});

it('will fill in a nested section from the ones above, each piece bound to its own', async () => {
  class Docs extends Mdx {
    tone = 'calm';
    h1 = 'h2' as const;
    em = 'i' as const;
    protected Card() {
      return <aside>{this.tone}</aside>;
    }
    protected Badge() {
      return <b>docs</b>;
    }
    Layout(props: { children?: any }) {
      return <main>{props.children}</main>;
    }
  }

  class Guides extends Mdx {
    em = 'u' as const;
    protected Badge() {
      return <b>guides</b>;
    }
  }

  let found: Mdx.Components = {};
  const Read = () => ((found = useMDXComponents()), null);
  const { default: Body } = await content(
    '# Title\n\nSome *text*.\n\n<Card />\n\n<Badge />'
  );
  const { html } = await renderToString(
    <Router>
    <Docs>
      <Guides>
        <Body />
        <Read />
      </Guides>
    </Docs>
    </Router>
  );

  expect(html).toContain(`<h2 id="title">Title</h2>`);
  expect(html).toContain('<u>text</u>');
  expect(html).toContain('<aside>calm</aside>');
  expect(html).toContain('<b>guides</b>');
  expect(html.match(/<main>/g)).toHaveLength(1);
  expect(found).not.toHaveProperty('Layout');
});

it('will refuse a URL param named for an element', async () => {
  class Docs extends Mdx {}

  const at = (param: string) =>
    renderToString(
      <Router url="/us">
        <Route to={`:${param}`}>
          <Docs {...{ [param]: 'us' }}>
            <Read />
          </Docs>
        </Route>
      </Router>
    );
  const Read = () => (useMDXComponents(), (<p>read</p>));

  expect((await at('lang')).html).toContain('<p>read</p>');
  await expect(at('code')).rejects.toThrow(
    'Docs: the URL param [code] sets the component for `code` - rename the param.'
  );
});

it('will export a table of contents to the given depth', async () => {
  expect((await content()).toc).toEqual([
    { depth: 2, id: 'part-one', title: 'Part one' },
    { depth: 3, id: 'deep', title: 'Deep' }
  ]);

  const deep = await evaluate(SOURCE, {
    ...runtime,
    remarkPlugins: [[remarkToc, { depth: 4 }]]
  } as any);

  expect(deep.toc).toHaveLength(3);
});

it("will publish the outermost document's contents while it shows", async () => {
  class Docs extends Mdx {}

  const docs = Docs.new();
  const page = [{ depth: 2, id: 'a', title: 'A' }];
  const partial = [{ depth: 2, id: 'b', title: 'B' }];

  const Contents = () => {
    const { toc } = Docs.get();
    return <aside>{toc.map((entry) => entry.title)}</aside>;
  };

  const { html } = await renderToString(
    <Component for={docs}>
      <Compiled toc={page}>
        <Compiled toc={partial}>
          <p>partial</p>
        </Compiled>
      </Compiled>
      <Contents />
    </Component>
  );

  expect(html).toContain('<p>partial</p>');
  expect(html).toContain('<aside>A</aside>');
  expect(docs.toc).toEqual([]);
  expect(
    (
      await renderToString(
        <Compiled toc={page}>
          <p>alone</p>
        </Compiled>
      )
    ).html
  ).toContain('<p>alone</p>');
});

describe('page', () => {
  class Docs extends Mdx {
    label = 'Docs';
    meta = { order: 1 };

    Layout(props: { children?: any }) {
      const { label = 'none', meta } = this.page;
      return (
        <article>
          <h1>{label}</h1>
          <i>{JSON.stringify(meta)}</i>
          {props.children}
        </article>
      );
    }
  }

  const Body = () => <p>body</p>;

  async function at(url: string, index: any = <Route as={Body} />) {
    const { html } = await renderToString(
      <Router url={url}>
        <Docs to="docs">
          {index}
          <Route
            to="setup"
            label="Setup"
            meta={{ description: 'Start' }}
            as={Body}
          />
          <Route to="guides" label="Guides">
            <Route label="All guides" as={Body} />
            <Route to=":id" label="Guide" as={Body} />
          </Route>
          <Route to="files">
            <Route to="*" label="File">
              <Route as={Body} />
              <Route none as={Body} />
            </Route>
          </Route>
          <Route none as={Body} />
        </Docs>
      </Router>
    );

    return html.replace(/<!--.*?-->/g, '');
  }

  it('will be known above the content, in a nested section too', async () => {
    expect(await at('/docs/setup')).toBe(
      `<article><h1>Setup</h1><i>{"description":"Start"}</i><p>body</p></article>`
    );
    expect(await at('/docs/guides')).toContain('<h1>All guides</h1>');
    expect(await at('/docs/guides/7')).toContain('<h1>Guide</h1>');
    expect(await at('/docs/files/a/b')).toContain('<h1>File</h1>');
  });

  it("will take the section's label and meta for an index without its own", async () => {
    expect(await at('/docs')).toContain(`<h1>Docs</h1><i>{"order":1}</i>`);
    expect(await at('/docs', <Route label="Intro" as={Body} />)).toContain(
      `<h1>Intro</h1><i>{"order":1}</i>`
    );
  });

  it("will be a page's own where it is the route, a rest param's below its bare path too", async () => {
    const own = async (url: string) =>
      (
        await renderToString(
          <Router url={url}>
            <Route to="docs">
              <Docs to="*" />
            </Route>
          </Router>
        )
      ).html;

    expect(await own('/docs')).toContain('<h1>Docs</h1>');
    expect(await own('/docs/a/b')).toContain('<h1>Docs</h1>');
  });

  it('will be empty where a route below claims the URL but shows no page', async () => {
    class Lost extends Docs {
      Default() {
        return <p>lost</p>;
      }
    }

    class Thing extends Route {
      Index() {
        return <p>thing</p>;
      }
    }

    const load = (DevRouter as any)[Symbol.for('@expressive/dev#route')];
    const bound = {
      level: { tag: '[id]', key: { name: 'id', kind: 'number' } }
    };
    const missing = (
      <Route
        none
        as={() => {
          throw new NotFound();
        }}
      />
    );

    const visit = async (url: string) => {
      const root = document.createElement('div');
      const unmount = render(
        <Router url={url}>
          <Lost to="docs">
            <Route to="things">
              <Route
                to=":id"
                label="Thing"
                as={load(
                  { default: Thing },
                  '[id]/index.tsx',
                  undefined,
                  bound
                )}>
                <Route as={() => null} />
                {missing}
              </Route>
              {missing}
            </Route>
            <Route to="items">
              <Route
                to=":id"
                label="Item"
                as={load({ default: Thing }, '[id].tsx', undefined, bound)}
              />
            </Route>
            <Route to="*" label="Rest" as={Body} />
          </Lost>
        </Router>,
        root
      );

      await settle();
      const shown = [
        root.querySelector('h1')!.textContent,
        root.querySelector('p')!.textContent
      ];
      unmount();

      return shown;
    };

    expect(await visit('/docs/things/7')).toEqual(['Thing', 'thing']);
    expect(await visit('/docs/things/abc')).toEqual(['none', 'lost']);
    expect(await visit('/docs/things/7/x')).toEqual(['none', 'lost']);
    expect(await visit('/docs/things')).toEqual(['none', 'lost']);
    expect(await visit('/docs/items/7')).toEqual(['Item', 'thing']);
    expect(await visit('/docs/items/abc')).toEqual(['none', 'lost']);
    expect(await visit('/docs/other')).toEqual(['Rest', 'body']);
  });

  it('will be empty where nothing matches', async () => {
    expect(await at('/docs/missing')).toBe(
      '<article><h1>none</h1><i></i><p>body</p></article>'
    );
    expect(
      (
        await renderToString(
          <Router url="/b">
            <Docs>
              <Route to="a" as={Body} />
            </Docs>
          </Router>
        )
      ).html
    ).toContain('<h1>none</h1>');
  });
});

it('will leave the Mdx to the document that published last', async () => {
  class Docs extends Mdx {}

  const docs = Docs.new();
  const Contents = () => (
    <aside>{Docs.get().toc.map((entry) => entry.title)}</aside>
  );

  const { html } = await renderToString(
    <Component for={docs}>
      <Compiled toc={[{ depth: 2, id: 'a', title: 'A' }]} />
      <Compiled toc={[{ depth: 2, id: 'b', title: 'B' }]} />
      <Contents />
    </Component>
  );

  expect(html).toContain('<aside>B</aside>');
  expect(docs.toc).toEqual([]);
});

describe('in the browser', () => {
  class Docs extends Mdx {}

  class Shown extends Model {
    toc = [{ depth: 2, id: 'a', title: 'A' }];
    key = 1;
  }

  async function mount() {
    const docs = Docs.new();
    const shown = Shown.new();
    const Page = () => {
      const { toc, key } = Shown.get();
      return (
        <Compiled key={key} toc={toc}>
          <p>page</p>
        </Compiled>
      );
    };
    const root = document.createElement('div');
    const unmount = render(
      <Component for={docs}>
        <Component for={shown}>
          <Page />
        </Component>
      </Component>,
      root
    );

    await settle();

    return { docs, shown, unmount };
  }

  it('will render a nested page again when a section above changes a component', async () => {
    class Guides extends Mdx {}

    const docs = Docs.new();
    const root = document.createElement('div');
    const Read = () => <p>{String(useMDXComponents().h1)}</p>;
    const unmount = render(
      <Component for={docs}>
        <Guides>
          <Read />
        </Guides>
      </Component>,
      root
    );

    docs.h1 = 'h2';
    await settle();

    expect(root.textContent).toBe('h2');
    unmount();
  });

  it("will keep a remounted page's contents published", async () => {
    const { docs, shown, unmount } = await mount();

    shown.key = 2;
    await settle();

    expect(docs.toc.map((entry) => entry.title)).toEqual(['A']);
    unmount();
  });

  it('will publish to each section above, leaving the outer one to a page shown after', async () => {
    const docs = Docs.new();
    const guides = Mdx.new();
    const shown = Shown.new();
    const entry = (title: string) => [{ depth: 2, id: title, title }];
    const Page = () =>
      Shown.get().key == 1 ? (
        <Component key="nested" for={guides}>
          <Compiled toc={entry('nested')} />
        </Component>
      ) : (
        <Compiled key="outer" toc={entry('outer')} />
      );
    const unmount = render(
      <Component for={docs}>
        <Component for={shown}>
          <Page />
        </Component>
      </Component>,
      document.createElement('div')
    );

    await settle();
    expect([docs.toc, guides.toc]).toEqual([entry('nested'), entry('nested')]);

    shown.key = 2;
    await settle();
    expect([docs.toc, guides.toc]).toEqual([entry('outer'), []]);
    unmount();
  });

  it("will publish a page's changed contents", async () => {
    const { docs, shown, unmount } = await mount();

    shown.toc = [{ depth: 2, id: 'b', title: 'B' }];
    await settle();

    expect(docs.toc.map((entry) => entry.title)).toEqual(['B']);
    unmount();
    await settle();
    expect(docs.toc).toEqual([]);
  });
});
