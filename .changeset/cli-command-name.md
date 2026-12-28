---
"@expressive/cli": minor
---

Breaking: `main(import.meta, Type, { as })` takes a required `name`, what the package's command is called under the shared root. It was the package name without its scope, which is still used for installed packages that give none.

The root now imports every member's bin before running a command, so a bin can set up a class that another package's command uses, and two packages may provide one command with the same class. Keep heavy imports inside `run()`. A bin that fails to import prints a warning on every run, and only its own command fails.
