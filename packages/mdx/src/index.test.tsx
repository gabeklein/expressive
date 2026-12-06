import { evaluate } from "@mdx-js/mdx";
import { Component } from "@expressive/mvc";
import { renderToString } from "@expressive/dom/server";
import * as runtime from "@expressive/dev/jsx-runtime";
import { expect, it } from "vitest";

import { Document, Mdx, useMDXComponents } from ".";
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
    const { toc, frontmatter } = Docs.get();
    return <aside>{frontmatter?.title as string}{toc.map(entry => entry.title)}</aside>;
  };

  const { html } = await renderToString(
    <Component for={docs}>
      <Document toc={page} frontmatter={{ title: "T" }}>
        <Document toc={partial}><p>partial</p></Document>
      </Document>
      <Contents />
    </Component>
  );

  expect(html).toContain("<p>partial</p>");
  expect(html).toContain("<aside>TA</aside>");
  expect(docs.toc).toEqual([]);
  expect(docs.frontmatter).toBeUndefined();
  expect((await renderToString(<Document toc={page}><p>alone</p></Document>)).html).toContain("<p>alone</p>");
});

it("will leave the Mdx to the document that published last", async () => {
  class Docs extends Mdx {}

  const docs = Docs.new();
  const Contents = () => <aside>{Docs.get().toc.map(entry => entry.title)}</aside>;

  const { html } = await renderToString(
    <Component for={docs}>
      <Document toc={[{ depth: 2, id: "a", title: "A" }]} />
      <Document toc={[{ depth: 2, id: "b", title: "B" }]} />
      <Contents />
    </Component>
  );

  expect(html).toContain("<aside>B</aside>");
  expect(docs.toc).toEqual([]);
});
