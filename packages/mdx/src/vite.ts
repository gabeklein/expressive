import { compile, type CompileOptions } from "@mdx-js/mdx";
import rollup, { type Options as MdxOptions } from "@mdx-js/rollup";
import rehypeShiki, { type RehypeShikiOptions } from "@shikijs/rehype";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdxFrontmatter from "remark-mdx-frontmatter";
import type { Plugin } from "vite";
import { parse } from "yaml";

import { remarkToc, type Options as TocOptions } from "./toc";

export interface Options extends Omit<MdxOptions, "jsxImportSource" | "providerImportSource"> {
  toc?: TocOptions;
  /** Shiki's rehype options, over light and dark GitHub themes; `false` leaves code blocks unhighlighted. */
  highlight?: false | RehypeShikiOptions;
}

const SHIKI = { lazy: true, fallbackLanguage: "text" };
const THEMES = { themes: { light: "github-light", dark: "github-dark" }, defaultColor: false } as const;

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;

const CONTENT = "export default function MDXContent(";

function publish(code: string) {
  return code.replace(CONTENT, "function MDXContent(") + [
    `import { Content as _Content } from "@expressive/mdx";`,
    `import { jsx as _contentJsx } from "@expressive/dev/jsx-runtime";`,
    `export default function MDXPage(props) {`,
    `  return _contentJsx(_Content, { toc, frontmatter, children: _contentJsx(MDXContent, props) });`,
    `}`,
  ].join("\n");
}

function about(source: string) {
  const data = parse(FRONTMATTER.exec(source)?.[1] ?? "");
  const { title, ...meta } = data && typeof data == "object" && !Array.isArray(data) ? data : {};

  return { label: typeof title == "string" ? title : undefined, meta: Object.keys(meta).length ? meta : undefined };
}

/**
 * Compiles `.mdx` for an `@expressive/dev` app - its JSX runtime, `Mdx` as the provider.
 *
 * Each module exports `frontmatter`, `toc` and its content as `default`. Headings get slug ids.
 * Under `app/`, an `.mdx` file is a route whose content is the page.
 */
export default function mdx({ toc, highlight, remarkPlugins, rehypePlugins, ...options }: Options = {}): Plugin {
  const remark: CompileOptions["remarkPlugins"] = [remarkFrontmatter, remarkMdxFrontmatter, remarkGfm, [remarkToc, toc], ...(remarkPlugins ?? [])];
  const rehype: CompileOptions["rehypePlugins"] = highlight === false ? [] : [[rehypeShiki, { ...SHIKI, ...(highlight && "theme" in highlight ? {} : THEMES), ...highlight }]];

  rehype.push(...(rehypePlugins ?? []));

  const base = rollup({
    mdExtensions: [],
    ...options,
    jsxImportSource: "@expressive/dev",
    providerImportSource: "@expressive/mdx",
    remarkPlugins: remark,
    rehypePlugins: rehype,
  }) as Plugin & { transform(this: unknown, code: string, id: string): Promise<{ code: string } | undefined> };

  return {
    ...base,
    async transform(code: string, id: string) {
      if (id.includes("?")) return;

      const out = await base.transform.call(this, code, id);
      return out && { ...out, code: publish(out.code) };
    },
    name: "expressive:mdx",
    enforce: "pre",
    api: {
      expressive: {
        routes: {
          extensions: [".mdx"],
          compile: async (source: string, path: string) => ({ code: String(await compile({ value: source, path }, { remarkPlugins: remark })), ...about(source) }),
        },
      },
    },
  };
}
