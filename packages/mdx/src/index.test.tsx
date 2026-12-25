// @vitest-environment happy-dom

import { evaluate } from "@mdx-js/mdx";
import { Component, Model } from "@expressive/mvc";
import { render } from "@expressive/dom";
import { renderToString } from "@expressive/dom/server";
import * as runtime from "@expressive/dev/jsx-runtime";
import { describe, expect, it } from "vitest";

import { Content, Mdx, useMDXComponents } from ".";
import { remarkToc } from "./toc";

const SOURCE = "# Title\n\nSome *text* and <Card />.\n\n## Part one\n\n### Deep\n\n#### Deeper\n";

async function content(source = SOURCE) {
  return evaluate(source, { ...runtime, useMDXComponents, remarkPlugins: [remarkToc] } as any);
}

it("will render plain tags with no Mdx above", async () => {
  const { default: Content } = await content("# Title\n\nSome *text*.");
  const { html } = await renderToString(<Content />);

  expect(html).toContain(`<h1 id="title">Title</h1>`);
  expect(html).toContain("<em>text</em>");
});

it("will render through the nearest Mdx's components", async () => {
  const { default: Content } = await content();

  class Docs extends Mdx {
    h1 = (props: { children?: any }) => <h1 className="big">{props.children}</h1>;
    Card = () => <aside>card</aside>;
  }

  const { html } = await renderToString(<Component for={Docs}><Content /></Component>);

  expect(html).toContain(`<h1 class="big">Title</h1>`);
  expect(html).toContain("<aside>card</aside>");
});

it("will export a table of contents to the given depth", async () => {
  expect((await content()).toc).toEqual([
    { depth: 2, id: "part-one", title: "Part one" },
    { depth: 3, id: "deep", title: "Deep" },
  ]);

  const deep = await evaluate(SOURCE, { ...runtime, remarkPlugins: [[remarkToc, { depth: 4 }]] } as any);

  expect(deep.toc).toHaveLength(3);
});

it("will publish the outermost document's contents while it shows", async () => {
  class Docs extends Mdx {}

  const docs = Docs.new();
  const page = [{ depth: 2, id: "a", title: "A" }];
  const partial = [{ depth: 2, id: "b", title: "B" }];

  const Contents = () => {
    const { toc } = Docs.get();
    return <aside>{toc.map(entry => entry.title)}</aside>;
  };

  const { html } = await renderToString(
    <Component for={docs}>
      <Content toc={page}>
        <Content toc={partial}><p>partial</p></Content>
      </Content>
      <Contents />
    </Component>
  );

  expect(html).toContain("<p>partial</p>");
  expect(html).toContain("<aside>A</aside>");
  expect(docs.toc).toEqual([]);
  expect((await renderToString(<Content toc={page}><p>alone</p></Content>)).html).toContain("<p>alone</p>");
});

it("will give a wrapper the page's frontmatter ahead of the content", async () => {
  const Page = (props: { children?: any }) => {
    const { frontmatter } = Content.get();
    return <article><h1>{String(frontmatter?.title)}</h1>{props.children}</article>;
  };

  class Docs extends Mdx {
    wrapper = Page;
  }

  const { default: Body } = await content("Some text.");
  const { html } = await renderToString(
    <Component for={Docs}>
      <Content frontmatter={{ title: "Hello" }}><Body /></Content>
    </Component>
  );

  expect(html).toMatch(/<article><h1>Hello<\/h1>.*<p>Some text\.<\/p>.*<\/article>/);
});

it("will leave the Mdx to the document that published last", async () => {
  class Docs extends Mdx {}

  const docs = Docs.new();
  const Contents = () => <aside>{Docs.get().toc.map(entry => entry.title)}</aside>;

  const { html } = await renderToString(
    <Component for={docs}>
      <Content toc={[{ depth: 2, id: "a", title: "A" }]} />
      <Content toc={[{ depth: 2, id: "b", title: "B" }]} />
      <Contents />
    </Component>
  );

  expect(html).toContain("<aside>B</aside>");
  expect(docs.toc).toEqual([]);
});

describe("in the browser", () => {
  class Docs extends Mdx {}

  class Shown extends Model {
    toc = [{ depth: 2, id: "a", title: "A" }];
    key = 1;
  }

  const settle = () => new Promise(resolve => setTimeout(resolve, 10));

  async function mount() {
    const docs = Docs.new();
    const shown = Shown.new();
    const Page = () => {
      const { toc, key } = Shown.get();
      return <Content key={key} toc={toc}><p>page</p></Content>;
    };
    const root = document.createElement("div");
    const unmount = render(<Component for={docs}><Component for={shown}><Page /></Component></Component>, root);

    await settle();

    return { docs, shown, unmount };
  }

  it("will keep a remounted page's contents published", async () => {
    const { docs, shown, unmount } = await mount();

    shown.key = 2;
    await settle();

    expect(docs.toc.map(entry => entry.title)).toEqual(["A"]);
    unmount();
  });

  it("will publish a page's changed contents", async () => {
    const { docs, shown, unmount } = await mount();

    shown.toc = [{ depth: 2, id: "b", title: "B" }];
    await settle();

    expect(docs.toc.map(entry => entry.title)).toEqual(["B"]);
    unmount();
    await settle();
    expect(docs.toc).toEqual([]);
  });
});
