---
"@expressive/router": minor
"@expressive/dev": minor
---

Rename `goto` to `go` on `Route` and `Router`. `Router.go` now takes an absolute path or a history delta, so `router.go('/posts')` and `router.go(-1)` share one method. `Route.go` hands a number to the router, does nothing given a falsy target, and no longer defaults to the route itself: write `route.go('.')` for that. `@expressive/dev`'s `Route.go` follows, an object still setting the route's own `[name]` param. The history move is now the protected `step(delta)`, so a `Router` subclass that overrode `go(delta)` overrides `step` instead. The router's `Redirect` now throws as it is made when its target is empty, where it was silently ignored - write `new Redirect('.')` for the catching Route.
