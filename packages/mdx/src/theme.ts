import { Css } from "@expressive/dev";

/** What `Prose` and `Docs` are styled with. A site sets the variables; colors follow the page's `color-scheme`. */
class Theme extends Css {
  readonly $ink = "--mdx-ink";
  readonly $soft = "--mdx-soft";
  /** The page `Docs` fills. */
  readonly $paper = "--mdx-paper";
  /** The link to the page, or heading, shown. */
  readonly $accent = "--mdx-accent";
  /** Behind code, tables and the sidebar. */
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

  readonly $medium = "@media (max-width: 1279px)";
  readonly $narrow = "@media (max-width: 767px)";

  row(gap?: number) {
    return { display: "flex", alignItems: "center", gap };
  }

  /** A button without the browser's look. */
  bare() {
    return { font: "inherit", color: "inherit", background: "none", border: 0, padding: 0, cursor: "pointer" };
  }
}

export const style = Theme.use({
  $ink: "light-dark(#121316, #ebebeb)",
  $soft: "light-dark(#646973, #b0b0b0)",
  $paper: "light-dark(#fafafa, #121212)",
  $accent: "light-dark(#3457d5, #93a7ff)",
  $raised: "light-dark(#f3f4f6, #191919)",
  $fill: "light-dark(#eaecef, #262626)",
  $line: "light-dark(rgb(176 181 191 / 0.45), rgb(102 102 102 / 0.4))",
  $mono: "ui-monospace, SFMono-Regular, Menlo, monospace",
  $radius: "12px",
  $gap: "20px",
  $offset: "28px",
});
