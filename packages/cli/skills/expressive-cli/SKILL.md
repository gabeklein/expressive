---
name: expressive-cli
description: Commands from Model classes (@expressive/cli) - argv onto fields, subcommands, help, and a command shared by several packages. Use when writing a CLI, adding a subcommand, sharing options between commands, or shipping packages that contribute to one command.
---

# @expressive/cli

```bash
npm install @expressive/cli @expressive/mvc
```

A command is a Model class. Input fields fill from argv before `new()`; `run()` is the command. `command(Root)` returns a `Run` - `await run(argv, out)` resolves the exit code, `out` being `console` or a test's `{ log, error }`.

```ts
import { arg, cmd, command, flag, main, opt } from "@expressive/cli";
import { Model } from "@expressive/mvc";

class Sync extends Model {
  entry = arg({ type: "file", exists: true, required: true, help: "module that creates connections" });
  force = flag({ short: "f", help: "rebuild drifted columns" });
  port = opt({ short: "p", default: 5432 });

  async run() { /* ... */ }        // undefined/true → 0, false → 1, number → itself; print output, don't return it
}

class Sql extends Model {
  sync = cmd({ from: Sync, help: "create missing tables" });
}

main(import.meta, Sql);            // runs only when this file is the process entry
```

Inputs: `arg` (next operand), `args` (remaining operands), `flag` (boolean, `--no-x` negates), `opt` (one value), `list` (repeated, `split` divides). Each takes `help`; `flag`, `opt` and `list` take `short`. Value inputs take `type` (`string`, `number`, `file`, `dir`, `path`), `parse`, `valid`, `ext` and `default`; single ones `required`, plural ones `min` and `max`. `file`/`dir`/`path` resolve against the working directory; `exists` checks them.

A `Steps` class (`@expressive/steps`) is a command too, by its `run()`.

## Subcommands

`cmd()` takes one object with exactly one of:

| Key | Command | `help` |
|---|---|---|
| `from: Class` | a class in hand | optional |
| `lazy: () => import("./sync")` | a module of this package, default-exporting the class, imported when routed to | optional |
| `peer: "@scope/pkg"` | another package's command - its `bin` named after the root command | optional |
| `run() { ... }` | inline, called on the parent, fills the parent's `arg`s | optional |

The field holds the routed child (`true` for inline), else `undefined`. Options of every class on the path work anywhere after their owner's name; only the last class takes operands. A class with commands and no `run` is a group.

Help: `--help`, `-h`, `help` in place of a command (`sql help sync`), or a group run alone prints help and exits 0. Usage errors exit 2, a throw exits 1.

A class's own `static help` describes it - in its parent's listing and atop its own help. `cmd({ help })` overrides it. Without either, listing a `lazy` or `peer` command imports its module to read the static, so keep command modules cheap to import - heavy dependencies go inside `run()`. A missing `peer` lists as `(not installed)`; routing to it exits 2 with an install command.

Routing reads each class from a bare instance, never activated, so help and usage errors start nothing. A class on the path is therefore constructed twice per run - keep construction free of side effects; work goes in `new()` or `run()`. A field calling `X.new()` starts even for help. `parse` and `valid` run against that bare instance, so they see only the value - don't read `this`.

## Added options

`add(Class)` accepts another Model's options and commands as this command's own - no name to type.

```ts
class Server extends Model {
  static help = "Server options";   // its heading in help

  port = opt({ short: "p", default: 3000 });
  open = flag({ help: "open the browser" });
}

class Dev extends Model {
  server = add(Server);

  run() { listen(this.server.port); }          // dev -p 80
}
```

The field holds a child Model with its own values and lifecycle; `Dev` gains no fields. Reach the command from it with `get(Dev)`. Its `run` is not called, and it can't declare `arg` or `args`. An option both declare is one option, filling both; a command both declare throws.

`add(() => import("./server"))` imports a default-exported class when the command is reached, before its options are read. The function may resolve to `undefined` - nothing is added and the field is `undefined` - so a command can take options from a package only when it is installed. A failed import fails the command; help still prints, noting it. The class must declare its inputs with the same copy of `@expressive/cli` - another throws.

Fields are read once construction ends, so `add` - like every input - goes in a field initializer or the constructor, not `new()`.

## One command across packages

Packages in one scope share a bin name - each ships its own command and finds the rest.

```ts
// @acme/db  dist/bin.js  ←  package.json "bin": { "acme": "dist/bin.js" }
import { cmd, main } from "@expressive/cli";
import { Model } from "@expressive/mvc";

class Db extends Model {
  static help = "migrate and seed";

  migrate = cmd({ lazy: () => import("./migrate") });
}

export default main(import.meta, Db, { as: "acme", name: "db" });
```

Whichever package the package manager links as `acme` is the root: its own command, called `name`, plus that of every installed package of the same scope whose `bin` has an `acme` entry. `filter: /^.../` replaces that same-scope default. Packages are searched from the working directory upward, then beside the running script - npm, bun and pnpm layouts; not Yarn PnP.

- Every member's bin is imported before anything runs, so a heavy import (Vite, a driver) goes inside `run()`. One that throws prints a warning; the rest work. Its `name` is unknown until it loads, so help lists it by package name, and an unknown command mentions it.
- Two packages may give one name with the same class - each bin can set it up first, such as registering a plugin on a static. With different classes, the one in the `node_modules` nearest the working directory wins; two in the same `node_modules` fail when run - two installed copies of the package they share do this too.
- `acme db migrate` hands `migrate` to `@acme/db`'s bin - each package parses with its own copy of `@expressive/cli`, so versions may differ. Only a root made by `main` hands off; a `cmd({ peer })` field routes in its parent's process, under the parent's options.
- `acme --help` lists each member by its `static help`, else its `package.json` `description`. Order: `priority` from each `main` config, higher first, then alphabetical.
- Imported, `main` runs nothing - it returns the class with its runner attached, for the root to call. Run as the entry without a third argument, the class alone is the command.
- A member whose bin predates this contract is routed in the root's process, which works only when both share one copy of `@expressive/cli` - release a family's packages together. A bin giving no `name` is called after its package; a root from before `name` calls every member that way.
