import { Theme } from "@expressive/mdx";

/** The library's theme, and a few names of the kit's own. */
class Kit extends Theme {
  readonly $here = "color-mix(in oklab, var(--mdx-accent) 12%, transparent)";
  readonly $shadow = "0 1px 3px rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)";
  readonly $dark = ":is(.dark, .dark *)";
}

export const style = Kit.use($ => ({
  /** A round button around an icon. */
  _icon: { bare: true, display: "grid", placeItems: "center", width: 32, height: 32, borderRadius: 8, color: $.soft, ":hover": { color: $.ink, background: $.fill } },
}));
