# _ modules

Server code of one route, in the route's folder. Calls, stubs and errors are as in [api/](api.md#calls).

In a route folder or `app/`: `_index.ts` is the folder's server module, `_name.ts` a named one. A module is one file - its support code goes in `api/`; `_` folders fail.

```ts
// app/(admin)/_index.ts - gates (admin)/ and below; calls at POST /admin/<name>
export default () => void Session.new();
export class Taken extends Error { status = 409; }
export async function rename(id: string, name: string) { /* throw new Taken(...) to refuse */ }

// app/(admin)/_report.ts - its default gates only its own calls, at POST /admin/report/<name>
export async function monthly() {}

// app/(admin)/index.tsx
import { rename, Taken } from "./_index";
```

- Async exports the client imports are calls, as from a plain `api/` module - same wire, stubs, imported-only serving, `Error` classes by id (`/admin#Taken`), types. Nothing else imports from a `_` module on the client.
- A named module's name is free - no route needed, several per folder. `_name.ts` beside a leaf `(name).tsx` is fine; beside a `(name)/` folder it fails - that folder's module is `(name)/_index.ts`.
- `default` is a gate, never a call - re-exported too (`export { default } from`; `export *` carries none, and fails where it leaves one out): `_index.ts`'s gates its folder and below, a named one's its own calls. Outermost first (`app/_index.ts` first), before every call, each time - `api/` gate semantics: throw to refuse (`HttpError` → status), `next` wraps, gate Models `X.get()`-able in the call. Nothing runs on page loads - guard a page from its Route. `api/index.ts` doesn't gate `_` calls.
- Pages answer GET, calls POST - a call never shadows a page; other methods on page paths behave as before. One server serves both, dev and both targets.
- A `_` module is an ES module - `.ts .tsx .js .jsx .mjs .mts`; `_name.cjs`/`.cts` fails generation.
- `_name.css`/`.scss`/`.less`/... is a plain file, not a `_` module - Sass partials work in `app/`.
- A `_` default that isn't a function at runtime refuses every call below it with 500 - dev and both builds.

## Who may import one

- Direct imports only from the module's own folder and below - client and server, `api/` too, any path spelling. The build holds `index.html` to it as well; dev can't - Vite gives every module request `index.html` as its importer. A leaf `(claim).tsx` may import a sibling `./_report`; keep a module to one route with `(route)/_index.ts`. Shared server code goes in `api/`.
- A plain module in the folder may re-export a `_` module's calls further out - only stubs reach the client and gates still run: gates, not the import rule, are the security boundary.
- Stubbed at generation and prerendering; never in the client bundle. Workers get stubs from `_` and `api/` under the same rules.
- Server scripts (`_` modules; `.ts .tsx .js .jsx .mjs .cjs .mts .cts` under `api/`) never reach the client through Vite's module graph, emitted assets or asset inlining: the client and worker builds fail on a `_` or `api/` file as a chunk module or emitted asset, or on a server script inlined as a base64 `data:` URI (Vite's inlining) in JS, CSS or HTML ("dist would carry ...").
- Outside that check: style preprocessors reading files themselves (Less `@import (inline)`/`data-uri()`, `@import`, `composes`), plugins reading files and emitting their own output, and `publicDir`. Other `api/` files stay out of chunks and emitted assets - keep server-only data in scripts.
- Privacy is by real path: a hard link without a `_` name is an ordinary client file - importing it (`?raw` too) ships it; inlining it as a `data:` URI fails when its bytes match a server script.
- Dev's dependency scan starts from route modules, so a module no route imports - a worker loaded by `new URL("./w.ts", import.meta.url)` - isn't scanned at startup; list it in `optimizeDeps.entries` to skip the one-time reload when its dependencies are found.

## Under a param

- A `_` module in a `[name]/` folder is served at its real path (`(order)/[id]/_index.ts`'s `total` is `POST /order/:id/total`; `_notes.ts` beside it `POST /order/:id/notes/<call>`).
- Its calls and default gate read the matched params on `this` as strings - `export default function (this: { id: string }) { ... }`; gates above run outermost first, each with its own level's params.
- Give each call a bare overload - `export async function total(): Promise<number>;` above `export async function total(this: { id: string }) { ... }` - so the client calls it without `this`.
- The client fills params from the page's path as the call is made - after an `await`, the page the user is on by then; before a navigation, the page it was made on; a call made outside the folder's pages rejects, naming the param it lacks.
- Param paths are page-only: anywhere else, a worker included, such a call rejects; other calls go out as they are.
- Params on `this` are client input - decoded, unvalidated, any string (`/`, `..` included); a page's `id = 0` doesn't constrain the call, and `POST /order/new/total` reaches `[id]`'s `total` with id `"new"` - check them like arguments.
- A module beside a param folder that a param path also serves, call name included, fails the build (`(vault)/_ledger.ts`'s `x` beside `(vault)/[id]/_index.ts`'s `x`) - unless its folder routes a page, which the param never takes (`(order)/(new)/` with an index beside `(order)/[id]/`).
- A `_` module in a `[...name]/` folder fails generation. A param never collides with `/api` or `build.assetsDir` - a static name wins over a param.

## What fails

- Fail generation: `(_x)`; any `_` folder; `_.ts` (use `_index.ts`); a module or route name holding `" : * # ? % \`; a `_` file in a plain folder; a `_` file that is empty or isn't an ES module script; two `_` modules on one path (`_index.ts` + `_index.tsx`); any link under `app/` (file or folder, wherever it points - move the files in); an unreadable folder under `app/`. Dotfiles, `node_modules` and tests are skipped, links included.
- Fail the build (in dev, refuse that module's calls - below): `_name.ts` beside a `(name)/` folder; a call under `/api` beside an `api/` folder, or under `build.assetsDir` (every segment compared - the message names the folder, module or call to rename); a class gate; a gate with no call or remote class at or below it; a `_` module that doesn't parse. A `_index.ts` call named like a sibling module or route is fine - different path or method. The build also fails on a problem in an unimported `_` module, as for `api/`.
- Dev: editing a `_` module re-registers its calls; adding or removing one updates routing. A save under `app/` logs each `_` problem once.
- A broken module serves nothing: a call at or below its path (below a broken gate, all it gates) answers 500 naming the problem; pages, other modules, `handle` and every POST that isn't a call keep working. A broken module's gate refuses inside dispatch, so a `handle` rewriting the URL reaches it too. Its own unrouted calls are told apart by its exported names as last scanned, read from its text when it doesn't parse; while generation fails, the last listing's calls answer its error. Unknown, so passed on: a call added since, or any call when generation broke before the session's first POST. A link added under `app/` fails generation on the next change.
- Any request for a `_` file - path, `/@fs/`, `/@id/`, any query - answers 404, module stubs aside.
