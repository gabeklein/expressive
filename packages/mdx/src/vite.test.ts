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
  expect(code).toContain("_contentJsx(_Content, { toc, frontmatter, children: _contentJsx(MDXContent, props) })");
  expect(code).not.toContain("export default function MDXContent");
});

it("will skip files it does not compile", async () => {
  const hook = mdx().transform as unknown as (code: string, id: string) => Promise<unknown>;

  expect(await hook.call({}, "x", "/app/page.ts")).toBeUndefined();
  expect(await hook.call({}, "# Hi", "/app/page.mdx?raw")).toBeUndefined();
});

it("will leave code unhighlighted, and take extra plugins", async () => {
  const seen: string[] = [];
  const code = await transform(mdx({ highlight: false, remarkPlugins: [() => () => void seen.push("remark")], rehypePlugins: [() => () => void seen.push("rehype")] }));

  expect(code).not.toContain("shiki");
  expect(seen).toEqual(["remark", "rehype"]);
});

it("will declare .mdx files under app/ as routes", async () => {
  const { routes } = mdx().api.expressive;
  const { code, label, meta } = await routes.compile(SOURCE, "/app/page.mdx");

  expect(routes.extensions).toEqual([".mdx"]);
  expect(label).toBe("Hello");
  expect(meta).toBeUndefined();
  expect(code).toContain("export const paths");
  expect(code).toContain("export default function MDXContent");
});

it("will give a route its frontmatter, the title as its label", async () => {
  const { routes } = mdx().api.expressive;

  expect(await routes.compile("---\ntitle: Hi\norder: 2\n---\n# Hi", "/a.mdx")).toMatchObject({ label: "Hi", meta: { order: 2 } });
  expect(await routes.compile("---\ntitle: 3\n---\n# Hi", "/a.mdx")).toMatchObject({ label: undefined, meta: undefined });
  expect(await routes.compile("# Hi", "/a.mdx")).toMatchObject({ label: undefined, meta: undefined });
});

it("will take a single highlight theme in place of the light and dark pair", async () => {
  const code = await transform(mdx({ highlight: { theme: "nord" } }));

  expect(code).toContain("shiki nord");
});

it("will ignore frontmatter that is not a mapping", async () => {
  const { routes } = mdx().api.expressive;

  expect(await routes.compile("---\n- a\n- b\n---\n# Hi", "/a.mdx")).toMatchObject({ label: undefined, meta: undefined });
});
