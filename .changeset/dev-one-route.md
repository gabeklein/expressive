---
"@expressive/dev": minor
"@expressive/mdx": minor
---

`Route` from `@expressive/dev` is now `@expressive/url`'s own class, extended for the routes files export. Drop `protected` from `Layout`, `Index`, `Default`, `Fallback` and `Catch` - TypeScript rejects it on them now:

```diff
- protected Index() {
+ Index() {
```

- A route module may extend `Route` from either package. One extending a second installed copy's fails generation, naming the file.
- An overridden `render()` calling `super.render()` gets the matched route below, without the hooks.
- An override of `go()` receives the finished path where it was called with an object.
- `super.Default()` is gone: throw `NotFound` to defer to the route above.
- A Route rendered in code behaves as in `@expressive/url`. Without a `fallback` it shows nothing while it suspends, where it left that to the route above - `fallback={false}` restores that. A relative `Redirect` from `@expressive/dev` thrown below it resolves against the file route it is in.
- In development, a Route rendered in code that declares a hook or `pages` warns once per class: only the Route a file exports shows them.
