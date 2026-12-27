# @expressive/mdx

## 0.1.0

### Minor Changes

- [#974](https://github.com/gabeklein/expressive/pull/974) [`95147d1`](https://github.com/gabeklein/expressive/commit/95147d110989ed9cf93eb474d686a14affe63f69) On a screen without room for "On this page" beside the page, the bar it folds into names the section being read, taking over from each heading as it scrolls under. The list opens over the page instead of pushing it down, and closes on a link, a press elsewhere, Escape or tabbing out. Below 1280px but above 768px, a followed heading lands 24px under the bar rather than 84px - replacing `Contents` with something taller there needs a larger `--mdx-offset`.

  A followed heading too near the page's end to scroll up is now marked as the one being read, at any width.

- [#965](https://github.com/gabeklein/expressive/pull/965) [`ec5c37e`](https://github.com/gabeklein/expressive/commit/ec5c37e435bf0447122ec41fded1759ea2cc1ceb) First release: MDX pages for an `@expressive/dev` app. An `.mdx` file in a route folder is a page, its frontmatter the route's label and meta.

  - `Mdx` - a Route whose fields and methods are the components its pages render through, unstyled.
  - `Prose` - a look for reading, with `Tabs`, `Cards`, `Callout`, `Steps` and copyable, titled code blocks.
  - `Docs` - a documentation site around it: sidebar, page contents, search, theme switch, previous and next.

- [#967](https://github.com/gabeklein/expressive/pull/967) [`5007487`](https://github.com/gabeklein/expressive/commit/50074877bb824f0f2a4eb7334aa23a46d971ff29) Pages of a `Prose` or `Docs` section animate from one to the next: the content slides sideways and fades, one way for a later page and the other for an earlier one. The sidebar stays still, its marker glides to the new page, and "On this page" fades in place. Back returns to where the page was left, sliding too. It uses the browser's view transitions, only once the next page is ready to show, and not for readers who prefer reduced motion.

### Patch Changes

- Updated dependencies [[`fd093ac`](https://github.com/gabeklein/expressive/commit/fd093ac2d8ef21d2bb8d87672a6ed5fc6c9165a6), [`da17953`](https://github.com/gabeklein/expressive/commit/da1795364de2fc58b84fd3c3304a88c7bb413a64), [`00a5832`](https://github.com/gabeklein/expressive/commit/00a583234bd9fd8810eb7748e3294827697f318d), [`7e6273c`](https://github.com/gabeklein/expressive/commit/7e6273cd7ea3d5b0c5a7f67aac351ae5aeed89e9), [`af11c25`](https://github.com/gabeklein/expressive/commit/af11c25bfc88d11140fe5511797a51395541dc3f), [`113606a`](https://github.com/gabeklein/expressive/commit/113606a12b16d731f0043e17ecb9bfbc992ab176)]:
  - @expressive/dev@0.9.0
