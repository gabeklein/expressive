import { jsx, jsxs } from "@expressive/dom/jsx-runtime";
import { expect, it } from "vitest";

import { render } from "./render";

it("will render a page, or the document around it alone", async () => {
  const node = () => jsxs("html", { lang: "en", children: [jsx("title", { children: "Site" }), jsx("body", { children: "page" })] });

  expect(await render(node())).toMatchObject({ html: expect.stringContaining("page"), shell: { html: ' lang="en"' } });

  const { html, shell } = await render(node(), { document: true });

  expect(html).not.toContain("page");
  expect(shell).toEqual({ html: ' lang="en"', body: "", head: "" });
});
