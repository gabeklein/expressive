import { evaluate } from "@mdx-js/mdx";
import { Component } from "@expressive/mvc";
import { renderToString } from "@expressive/dom/server";
import * as runtime from "@expressive/dev/jsx-runtime";
import { expect, it } from "vitest";

import { Mdx, useMDXComponents } from ".";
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
