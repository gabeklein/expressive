---
"@expressive/mdx": minor
---

On a screen without room for "On this page" beside the page, the bar it folds into names the section being read, taking over from each heading as it scrolls under. The list opens over the page instead of pushing it down, and closes on a link, a press elsewhere, Escape or tabbing out. Below 1280px but above 768px, a followed heading lands 24px under the bar rather than 84px - replacing `Contents` with something taller there needs a larger `--mdx-offset`.

A followed heading too near the page's end to scroll up is now marked as the one being read, at any width.
