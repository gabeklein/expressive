---
"@expressive/url": patch
---

A layout keeps its route's params while a page below it shows: at `/projects/42/tasks`, the route `:id` around `tasks` has `match.id`, where `match` was `undefined` unless its path ended in `*`. `active` and `matches` now follow routes that mount further down, so a breadcrumb or title above them is right after moving into a section.
