import { Css } from "@expressive/dev";

/**
 * The `Css` pack `Prose` is styled with, for pieces shown with it that match.
 *
 * Use it as is, or extend it with names of your own. Its variables are `--mdx-*` in CSS, for a site to set.
 * Their values come with `Prose`, and colors follow the page's `color-scheme`.
 */
export class Theme extends Css {
  readonly $ink = "--mdx-ink";
  readonly $soft = "--mdx-soft";
  /** Behind code and tables. */
  readonly $raised = "--mdx-raised";
  /** Behind inline code, table heads and a control under the pointer. */
  readonly $fill = "--mdx-fill";
  readonly $line = "--mdx-line";
  readonly $mono = "--mdx-mono";
  readonly $radius = "--mdx-radius";
  /** Between blocks. */
  readonly $gap = "--mdx-gap";
  /** Left above a heading a link scrolls to. */
  readonly $offset = "--mdx-offset";

  /** A line around, or along one side. */
  edge(side: "" | "Top" | "Bottom" | "InlineStart" | "InlineEnd" = "") {
    return { [`border${side}`]: ["1px", "solid", "var(--mdx-line)"] };
  }

  /** A button without the browser's look. */
  bare() {
    return { font: "inherit", color: "inherit", background: "none", border: 0, padding: 0, cursor: "pointer" };
  }
}

class Own extends Theme {
  heading(fontSize: string) {
    return { fontSize, fontWeight: 600, lineHeight: 1.33, color: "var(--mdx-ink)", scrollMarginTop: "var(--mdx-offset)" };
  }
}

export const style = Own.use({
  $ink: "light-dark(#121316, #ebebeb)",
  $soft: "light-dark(#646973, #b0b0b0)",
  $raised: "light-dark(#f3f4f6, #191919)",
  $fill: "light-dark(#eaecef, #262626)",
  $line: "light-dark(rgb(176 181 191 / 0.45), rgb(102 102 102 / 0.4))",
  $mono: "ui-monospace, SFMono-Regular, Menlo, monospace",
  $radius: "12px",
  $gap: "20px",
  $offset: "28px",
});
