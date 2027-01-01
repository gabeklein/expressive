# Classes from a package

Any package can give its classes a client half - a record type, a store, a queue. It opts in with an `rpc-runtime` path in its `exports` - as with `jsx-runtime`, only generated code imports it:

```json
{ "exports": { ".": "./server.js", "./rpc-runtime": "./rpc-runtime.js" } }
```

A server module may then export a class whose `extends` chain ends at a class the `rpc-runtime` exports. Its stub imports the same name from `<pkg>/rpc-runtime` and asks it for the client's class - the server's class body, fields and methods never ship. The rpc-runtime's exports are the remote bases; the package's other exports are as before.

```ts
// api/notes.ts
import { Table } from "some-store";

export class Note extends Table {
  text = "";
}

// client
import { Note } from "../api/notes";

await Note.add({ text: "Hello" });   // whatever the package's client class offers
```

The base carries one static per side:

- In `rpc-runtime`: `static client({ address, name }, send)` returns the client's class. `send(body)` is one call to `address` - through the folder's gates, [values](SKILL.md#values) both ways, resolving what the server's function returned.
- In the entry the server imports: `static server({ address, name })` returns the function answering each `body`. Called on the app's own class once, in no request - `Current` throws there and any `AsyncLocalStorage` reads as it did when the server loaded, so read the caller, and use a connection, in the function. What it closes over is shared by every user.

A gate guards requests to the class at its address, nothing more. Where the function reaches another of the package's classes, no gate of that one runs - the package checks access itself, by rules of the class's own, say.

```ts
// rpc-runtime.js
static client({ name }, send) {
  return class extends this {
    static find(where) { return send(where); }
  };
}

// server.js
static server() {
  return where => this.find(where);
}
```

A class is served at its module's path and its name in kebab case - `UserProfile` of `api/types.ts` at `POST /types/user-profile`, in that spelling alone. Two exports of one address fail the build, as does a class beside a module of its name.

rpc carries `body` and the answer and reads neither - an operation goes in `body`. An `rpc-runtime` that is missing or not an ES module fails the build, as does a target outside the package; a base without `client` throws when the stub loads, one without `server`, or whose `server` throws, is async or returns no function, when the server starts - under `@expressive/dev`, at the class's first request.

- Only the stub imports `rpc-runtime`. The app's own imports of the package, client code included, are untouched - a `Table` the page imports and the one behind `Note` are two classes.
- `rpc-runtime` runs in a browser: ESM, nothing server-only.
- A class extending another remote class its module exports is made by that one's client class - `class Draft extends Note` is a subclass on the client too, when `client` returns `class extends this`. A parent exported from another module is skipped for the package's base.
- A target is a file, or conditions read in order among `browser`, `module`, `import` and `default` - `development`/`production` are not, so keep the same exports under both; one naming nothing a client can load fails the build. Subpath patterns (`./*`), npm aliases, a `resolve.alias` on the package name, Vite's `dedupe` and PnP are not read.
- A linked package's `package.json` and `rpc-runtime` are watched; an installed one's are not - restart after changing them, or after a linked one gains an `rpc-runtime`.
- `send` carries values, not the package's own error classes - an error the server's function throws arrives as a plain failure unless the app exports its class.
- A base `rpc-runtime` does not export, or from an installed package without one, is as before - taken for an Error class, [checked when the server loads](SKILL.md#errors). An `export *` rpc cannot read through - from another package, a missing file, a non-module - counts as exporting it.
- A base may come through your own modules - by path or alias, re-exported or through `export *`. One from a linked workspace package without an `rpc-runtime` is followed too - what can't be traced there is taken for an Error. An installed package's, or any resolved inside `node_modules` (`resolve.preserveSymlinks`), is not followed.
- A package is the one in `node_modules` above the importing module, else the `package.json` of that name above where the specifier resolves.

Types are the server class's - the package's client class should honour what it can and throw by name for the rest.

## An instance a call returns

A call may return an instance of a class served, anywhere in its value - so may the function `server` returned, answering `send`. It arrives as the client's class when both sides opt in:

- Server: a `toJSON()` on the instance - only what it gives is sent, beside the class's address.
- `rpc-runtime`: a static `fromServer(value)` on the class `client` returned makes the instance.

```ts
// server.js
toJSON() { return { id: this.id, text: this.text }; }

// rpc-runtime.js
static fromServer(value) { return Object.assign(new this(), value); }
```

`fromServer` is synchronous - throw a promise to wait for something first; it is called once more when that resolves. If it rejects, or a promise is thrown again, the value arrives as `toJSON` gave it. The call's `timeout` and `signal` cover the wait.

The value arrives plain, though typed as the class, when its own class is not served - a subclass of one that is does not count - or has no `fromServer`, or the page never uses it - an import nothing uses is dropped from the build, so name the class where you need its methods. A page's own subclass is not made: `class Shown extends Note` gets a `Note`. A client can't send an instance - an argument holding one is a 400; send its id.

## One per import path

An `rpc-runtime` stands in for the path beside it: a base imported from `some-store/files` is looked up, by the same export name, in `some-store/files/rpc-runtime` - never in the root's. One file holds any number of bases, so a package with one entry needs one.

```json
{
  "exports": {
    ".": "./index.js",
    "./rpc-runtime": "./rpc-runtime.js",
    "./files": "./files.js",
    "./files/rpc-runtime": "./files.rpc-runtime.js"
  }
}
```

```ts
// api/uploads.ts
import { Bucket } from "some-store/files";   // the client's comes from "some-store/files/rpc-runtime"

export class Avatars extends Bucket {}
```

- A path without its own is as before, whatever the root has.
- A base exported from two paths: `export * from "some-store/rpc-runtime"` in the second's runtime. Likewise for a package re-exporting another's base.
