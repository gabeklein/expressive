---
"@expressive/url": patch
---

`BrowserRouter` no longer adds a history entry for the address already showing, as `Router` never did - a link to the current page, or `query.set` with the value it has, left Back with a step that did nothing. A `Link` whose `to` has a query or hash now has `match` and `active` by its path; it never matched before.
