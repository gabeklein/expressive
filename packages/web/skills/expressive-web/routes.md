# Routes in app/

Details beyond [SKILL.md](SKILL.md): hooks, page order, placements, params, and what fails generation.

## Names

- `app/`: `(name)/` is a routed folder with `index.tsx` as its own module; the segment is `name`. A script's name starting with one `_` is server code private to its folder - [server-modules.md](server-modules.md); `(_x)` fails generation; `__name` (`__snapshots__`, `__mocks__`) is left to tools. A `(name)` below a plain folder fails generation (unreachable).
- A `(name)` leaf exports `default`, else generation fails. `(name).tsx` beside a `(name)/` folder that routes anything fails generation - the folder's page is its `index`.
- A param without a name (`[]`, `[...]`), one that isn't an identifier, one named for a prop the route owns (`[children]`, `[path]`, `[Index]`…), and `:x` or `*x` names fail generation. Until a `(name)` route exists, a plain file exporting `Page`, `Layout`, `Loading`, `Catch` or `Params` fails with its rename to `(name)`.

## Route modules

- A default that is not a function, `Component` or `Route` class - a plain `Model` class, a class extending the `Route` of a second installed copy of `@expressive/url` - fails generation. A leaf without a default export fails; an `index` without one passes its folder through.
- `Page`, `Layout`, `Loading`, `Catch`, `Params`, `label`, `paths` or `Router` exported by name fails generation, naming each replacement: `Index()`, `Frame()`, `Fallback()`, `Catch()`, a `[name]` folder or file, `label`, `static paths()` on the Route - a `params` field fails too, naming `[name]`; the root renders `Router` from `@expressive/web` - no custom one.

### Hooks

- In development, a `Frame` that ignores `children` - never reads them, nor places the matched file route below - warns once per class - reading counts, so a `Frame` that shows them only sometimes should take `{ children }` in its signature. None warns at its own path or under an overridden `render()`.
- Any path no file serves is served as the app with a 404 status, and the nearest `Default` renders it. A `Default` may throw `Redirect` - `path` maps old addresses.
- `reset()` builds the Route again where it stands, as if navigated to: a fresh instance, `new()` and required fields run again, the routes below remount. Override it to work first and call `super.reset()`, or to refresh in place. From outside: `Blog.get().reset()`.
- `render()` overridden routes by hand - the hooks go unused unless it places them (`<this.Index />`). `this.children` is the matched file route below, empty at the Route's own path. Code routes (`<Route to="x" as={X} />`, or `to` with content) belong only here - development warns of them in `Frame`, `Index` or `Default`, and of a placement in `Index` or `Default`, which places nothing. The server never sees them: a cold load of one gets a 404 status and the app routes it.
- A member beats its hook: a Route declaring `catch()` never shows `Default` or `Catch`; a `fallback` other than the default covers the Route's own data in place of `Fallback`, which still covers what `Frame` wraps.
- `Route` is `@expressive/url`'s own class. Its hooks, `pages` and `reset()` work only on the Route a file exports; one rendered in code (`<Route as={X} />`) ignores them, and development warns once per class. It is its own boundary: without a `fallback` it shows nothing while it suspends - `fallback={false}` leaves that to the one above. Throw `Redirect` from `@expressive/url` there for a relative path; `@expressive/web`'s goes to the file route above, which resolves it.
- Navigating away from `Catch` (`this.go("/")`, a link, back) ends the error; returning to the path builds the Route again.
- Built when its route enters, with its params applied before `new()`; a param change rebuilds it, leaving destroys it. Its effects start in the browser only.
- `fallback` - shown while its data or a route below suspends on a cold load; `Fallback` is its component form. Default none - the nearest one above shows. Its own code load is the parent's.
- `catch(error)` - catches its data, guards and the routes below, `NotFound` included - `Default` and `Catch` are its component forms. Set `this.fallback` to show something; return a promise to hold it until it settles - resolving renders afresh. The path changing or a hot update ends it too. Throwing or rejecting hands the error to the `catch()` above; a route without one passes errors up. Unmatched paths below a folder throw `NotFound` there; with nothing to take it, the root shows a plain 404.
- A `Redirect` to another origin or a path no route serves loads it in full (`window.location.assign`). A redirect immediately followed by another, or one that can't be followed (a bad URL or protocol), shows `catch()` or `Catch`; `a → b → c` stops at `b`.
- `label` - names the route for breadcrumbs (`Route.get().parent.label`), a string.
- `static paths()` - below a required or rest param, the absolute paths a prerendering build renders; may be async. Bundled with the client - no Node APIs; use static imports, `import.meta.glob` or an absolute-URL `fetch`.
- Generation imports every route module in Node to read its params' fields and `label` off `new X()`. Dev runs it in the dev server under the whole Vite config, re-running what an edit changed as Vite's module graph tracks it - `import.meta.glob` and plugins' watched files included. A build reads `vite.config.ts` and applies the plugins a build applies (by `apply`) but the host's own, without `buildEnd`/`closeBundle`; `.env` values reach `import.meta.env.NAME`. `api/` imports are empty there but for a blank class per class exported by name, and stylesheets empty - a CSS module's class names read as their keys.
- Hot reload keeps a Route and its state through edits to `render()`, its hooks and methods; an edit to `new()` rebuilds it, an edit to fields reloads the page. A hot update ends a shown `catch()` or `Catch`; a shown `Default` takes the edit in place.

### Placing routes

- `<Route to="notes" label="Notes" />` - no `as`, no content - in `Frame` or `render()` mounts the file route `notes` there; it never shows in `children`. Unplaced file routes render in `children`. Placements are read from the JSX `Frame` or `render()` returns - through elements and pathless routes, not from inside another component's own render. A name with no file route fails in the browser, naming the file routes there.
- A placement's `label` names the level above the placed route - `Route.get().parent.label` reads it there.
- A pathless group, `<Route as={Staff}>…placements…</Route>`, renders `Staff` only where a route inside it matches; a plain `<Staff>…</Staff>` always renders.

### Ordering pages

`pages` on a folder's Route lists what it routes, in order, in place of its entries' names:

```tsx
// app/(docs)/index.tsx
export default class Docs extends Route {
  pages = ["setup", "guides", "[id]"];
}
```

- `"setup"` is `setup.tsx`, `(setup).tsx`, `setup/` or `(setup)/` - or a plugin's page, `setup.mdx`; a param is `"[id]"`. Plain names need no parentheses there; one that routes by its own name wins over a plain one beside it. A folder below follows its own index.
- Fails generation: a name with no page, one listed twice, `"index"` (shown without being listed), and an `.mdx` page, `(name)` or param left out. Other files left out are code.
- The list orders the routes over `meta.order`; params still match last.
- Generation reads the initial value - keep it constant there. Set it later to reorder pages or withhold them - a withheld page no longer matches: its URL is a 404, or a listed `[...rest]`'s. Its code still ships. A name not there at first is an error, raised as the change applies rather than from the assignment - no `catch()` sees it. `NavLinks` in the Route follows; one above it, at its next render.
- `index.json` in place of `index.tsx` labels and orders a folder without a class: `{ "label": "Guides", "meta": {}, "pages": ["b", "a"] }`, no other fields. It is no page - the folder's path is a 404, and `NavLinks` renders the folder through `Group`, not `Item` - unless an `index.mdx` is beside it.

### Page file types from a plugin

A Vite plugin can make a file type it compiles into pages, declaring `api.expressiveRoutes` - `{ extensions, describe?(module) }`, `RouteType` from `@expressive/web/vite`. In a route folder each such file is a page by its plain name, `default` the page - for `.mdx`, `(docs)/guide.mdx` is `/docs/guide`; `[name]` is a param. A name in parentheses, or a page in a plain folder, fails generation. A `_name` is a partial - importable, never a page. An `index` shows inside the Route of an `index.tsx` beside it, which then has no `Index`. A path served twice fails generation. `describe` returns the route's `label` and `meta`, plain JSON. Siblings of any type sort by a numeric `meta.order`, those without one last - a Route class's `meta` field counts. With no Vite config, an installed `@expressive/mdx` is added for `.mdx`; with one, add `mdx()` from `@expressive/mdx/vite` - without it, an `.mdx` file in a route folder fails generation.

## Params

- `id = ""` or `id = 0` - the URL must supply it. Another string or number - the bare path's default; such a `[name]` can't sit beside its folder's `index`, which serves that path too. `rest: string[] = []` on a `[...rest]` route - the rest of the path.
- The `[name]` module (`[id].tsx`, or `[id]/index.tsx`) sets the type for every route on its path - a function page below `[id]/index.tsx` with `id = 0` gets a number; with no Route field there it is a required string.
- Values arrive decoded, in `app/` and `api/` alike (`a%20b` → `"a b"`; each rest segment alone, `%2F` kept inside it); a segment that doesn't decode (`%ZZ`) arrives as written.
- A route below a param declares it with the same type or leaves it out - any other value fails generation (`id = false`, `id = null` too), naming the module that sets it. `Room.get().id` reads it from the Route that declares it.
- One param per folder; a name used twice on one path fails. A rest param's folder holds `index` alone.
- A static name wins over a param at its level: beside `(convoy)/(maker)/[id].tsx`, `/convoy/maker/3` is the maker and `/convoy/maker` a 404 in `(convoy)/index`'s `catch()` - never convoy "maker".
- A default serves the bare path and the param path: `/room` and `/room/new` render alike, as separate visits - moving between them rebuilds the route. A relative link on the bare path fills the default (`notes` on `/room` → `/room/new/notes`). `this.go({ id })` - or `Room.get().go({ id })` below - goes to the route's own path with it, defaults filled; only the route whose `[name]` it is sets it, while it matches; an empty, `.` or `..` value throws. Static names and number checks see the decoded segment (`/%73hop` is the static `shop`).
- A number that doesn't convert, or a missing required segment, doesn't match - the nearest `Default` or `catch()` above shows the 404 and nothing at the level loads.
- Prerendering: a defaulted bare path renders like a static page; a required or rest param needs `static paths()`.
