import { expect, it } from "vitest";

import mdx from "./vite";

const SOURCE = "---\ntitle: Hello\n---\n\nexport const paths = () => [];\n\n# Hi\n\n```ts\nconst a = 1;\n```\n";

async function transform(plugin: ReturnType<typeof mdx>, source = SOURCE) {
  const hook = plugin.transform as unknown as (code: string, id: string) => Promise<{ code: string }>;
  return (await hook.call({}, source, "/app/page.mdx")).code;
}

it("will compile to the app's JSX runtime and Mdx components", async () => {
  const code = await transform(mdx());

  expect(code).toContain(`from "@expressive/dev/jsx-runtime"`);
  expect(code).toContain(`from "@expressive/mdx"`);
  expect(code).toContain(`export const frontmatter = {`);
  expect(code).toContain(`export const toc = [];`);
  expect(code).toContain("shiki");
});

it("will leave code unhighlighted, and take extra plugins", async () => {
  const seen: string[] = [];
  const code = await transform(mdx({ highlight: false, remarkPlugins: [() => () => void seen.push("remark")], rehypePlugins: [() => () => void seen.push("rehype")] }));

  expect(code).not.toContain("shiki");
  expect(seen).toEqual(["remark", "rehype"]);
});

it("will declare .mdx files under app/ as routes", async () => {
  const { routes } = mdx().api.expressive;
  const code = await routes.compile(SOURCE, "/app/page.mdx");

  expect(routes.extensions).toEqual([".mdx"]);
  expect(code).toContain("export const paths");
  expect(code).toContain("export default function MDXContent");
});
