import { compile, type CompileOptions } from "@mdx-js/mdx";
import rollup, { type Options as MdxOptions } from "@mdx-js/rollup";
import rehypeShiki from "@shikijs/rehype";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdxFrontmatter from "remark-mdx-frontmatter";
import type { Plugin } from "vite";

import { remarkToc, type Options as TocOptions } from "./toc";

export interface Options extends Omit<MdxOptions, "jsxImportSource" | "providerImportSource"> {
  toc?: TocOptions;
  /** Shiki's rehype options; `false` leaves code blocks unhighlighted. */
  highlight?: false | Record<string, unknown>;
}

const SHIKI = { themes: { light: "github-light", dark: "github-dark" }, defaultColor: false, lazy: true, fallbackLanguage: "text" };

/**
 * Compiles `.mdx` for an `@expressive/dev` app - its JSX runtime, `Mdx` as the provider.
 *
 * Each module exports `frontmatter`, `toc` and its content as `default`. Headings get slug ids.
 * Under `app/`, an `.mdx` file is a route whose content is the page.
 */
export default function mdx({ toc, highlight, remarkPlugins, rehypePlugins, ...options }: Options = {}): Plugin {
  const remark: CompileOptions["remarkPlugins"] = [remarkFrontmatter, remarkMdxFrontmatter, remarkGfm, [remarkToc, toc], ...(remarkPlugins ?? [])];
  const rehype: CompileOptions["rehypePlugins"] = highlight === false ? [] : [[rehypeShiki, { ...SHIKI, ...highlight }]];

  rehype.push(...(rehypePlugins ?? []));

  return {
    ...(rollup({
      ...options,
      jsxImportSource: "@expressive/dev",
      providerImportSource: "@expressive/mdx",
      remarkPlugins: remark,
      rehypePlugins: rehype,
    }) as Plugin),
    name: "expressive:mdx",
    enforce: "pre",
    api: {
      expressive: {
        routes: {
          extensions: [".mdx"],
          compile: async (source: string, path: string) => String(await compile({ value: source, path }, { remarkPlugins: remark })),
        },
      },
    },
  };
}
