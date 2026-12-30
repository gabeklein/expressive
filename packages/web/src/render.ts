import { renderToString } from "@expressive/dom/server";

interface Options {
  signal?: AbortSignal;
  /** Render down to `<body>` alone. */
  document?: boolean;
}

/** Render a page, or the document around every page. */
export const render = (node: Parameters<typeof renderToString>[0], { signal, document }: Options = {}) => renderToString(node, { signal, shell: document ? "only" : true });
