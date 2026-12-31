# @expressive/cli

Commands from [`@expressive/mvc`](https://www.npmjs.com/package/@expressive/mvc) classes: fields are the arguments and options, `run()` is the command.

```bash
npm install @expressive/cli @expressive/mvc
```

```ts
// greet.ts
import { arg, flag, main, opt } from "@expressive/cli";
import { Model } from "@expressive/mvc";

class Greet extends Model {
  static help = "Say hello.";

  name = arg({ required: true, help: "who to greet" });
  times = opt({ short: "n", default: 1, help: "how often" });
  loud = flag({ help: "in capitals" });

  run() {
    const line = `Hello, ${this.name}!`;

    for (let i = 0; i < this.times; i++) console.log(this.loud ? line.toUpperCase() : line);
  }
}

export default main(import.meta, Greet);
```

```
$ node greet.ts Ann -n 2 --loud
HELLO, ANN!
HELLO, ANN!

$ node greet.ts --help
Usage: greet [options] <name>

Say hello.

Arguments:
  <name>  who to greet

Options:
  -n, --times <number>  how often (default: 1)
  --loud                in capitals
  -h, --help            show this help
```

- Field types follow their settings - `name` is a `string`, `times` a `number`.
- `cmd` nests commands: a class, one imported only when run, or another package's.
- `add` takes the options of another class as the command's own.
- Packages can share one command - each ships its own part, and the one installed finds the rest,
  nearest `node_modules` first.
- `command(Greet)` returns a function of argv that resolves the exit code, for tests.

The full guide is `skills/expressive-cli/SKILL.md` in this package.
