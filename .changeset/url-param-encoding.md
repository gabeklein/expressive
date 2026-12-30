---
"@expressive/url": minor
"@expressive/dev": minor
"@expressive/web": minor
---

Route params are plain values both ways. `route.match` gives each `:name` decoded, and `route.go({ name })` encodes it - `go({ id: "a/b" })` left the route, and `"a?b"` lost all after the `?`.

Remove `decodeURIComponent` around a `match` value and `encodeURIComponent` around one given to `go`, or it runs twice. `match["*"]` stays as written in the URL, and so does a path string given to `go` or a link. `go` throws for an empty, `.` or `..` param, which a URL drops.
