---
"@expressive/cli": minor
---

`add(Class)` gives a command another Model's options and commands, with no subcommand name to type. The field holds that Model, filled with its own values, and help lists its options in their own section. `add(() => import("./module"))` loads the class when the command is reached, and adds nothing if the function resolves to `undefined`.
