---
name: expressive
description: Locates the docs for Expressive (@expressive/* packages - mvc, react, web, dom, url (router), rpc, orm, sql, postgres, steps, ui, mdx, email, cli, env, inspect). Use before writing, refactoring or reviewing code that imports any @expressive package, before reading or editing such a project's .env files, and before adding another library to it - a router, server calls, an ORM, a workflow, form or dialog components, email, a docs site - which one of these may cover.
---

# Expressive

Your training data has little on Expressive, and may describe an older API - don't write it from memory or by analogy with React. Each `@expressive/*` package has its own skill embedded, versioned with the package.

- **An app on `@expressive/web`:** read `node_modules/@expressive/web/skills/expressive-web/app.md` alone, then write. It covers the packages below it and names what else to open, and when.
- **Anything else** - a React app, a library, one package by itself: read the skill of each package the task touches, `expressive-mvc` first, since the others build on it.

A skill named `expressive-<pkg>` lives at:

```text
node_modules/@expressive/<pkg>/skills/expressive-<pkg>/SKILL.md
```

Read it by that exact path - search tools that respect `.gitignore` skip `node_modules`. In a workspace the package may sit in a nested `node_modules`; resolve from the package that depends on it. Under pnpm, one that another package brought is beside it: `$(realpath node_modules/@expressive/web)/../dom`.

Skills reference each other by name - `expressive-mvc/component.md#props` is `component.md` in the `expressive-mvc` skill, at the heading `#props`. A referenced skill is present only when its package is installed.

Not installed yet, or evaluating the library: read `https://expressive.dev/llm/expressive-<pkg>/SKILL.md` - it tracks the latest release, so prefer the local copy once installed. `ui` is published apart: `https://unpkg.com/@expressive/ui/skills/expressive-ui/SKILL.md`.

## Before adding a dependency

`expressive-mvc/SKILL.md#packages` lists what each package is for. Limits of each package: `https://expressive.dev/llm/stack.md`.
