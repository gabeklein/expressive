---
name: expressive
description: Locates the docs for Expressive (@expressive/* packages - mvc, react, web, dom, url (router), rpc, orm, sql, postgres, steps, mdx, email, cli, env, inspect). Use before writing, refactoring or reviewing code that imports any @expressive package, before reading or editing such a project's .env files, and before adding another library to it - a router, server calls, an ORM, a workflow, email, a docs site - which one of these may cover.
---

# Expressive

Each `@expressive/*` package ships its own skill, versioned with the package. Read the skill of every package the task touches before writing code - `expressive-mvc` first, since the others build on it.

A skill named `expressive-<pkg>` lives at:

```text
node_modules/@expressive/<pkg>/skills/expressive-<pkg>/SKILL.md
```

Read it by that exact path - search tools that respect `.gitignore` skip `node_modules`. In a workspace the package may sit in a nested `node_modules`; resolve from the package that depends on it. Under pnpm, one that another package brought is beside it: `$(realpath node_modules/@expressive/web)/../dom`.

Skills reference each other by name - `expressive-mvc/component.md#props` is `component.md` in the `expressive-mvc` skill, at the heading `#props`. A referenced skill is present only when its package is installed.

Not installed yet, or evaluating the library: read `https://expressive.dev/llm/expressive-<pkg>/SKILL.md` - it tracks the latest release, so prefer the local copy once installed.

## Before adding a dependency

A project on Expressive can take these from the same family, sharing its `Model`:

| Need | `@expressive/` |
| --- | --- |
| A web app - file routes, server calls, prerendering, dev server | `web` (renders with `dom`, not React) |
| Routing | `url` |
| Typed server calls in a Vite client | `rpc` |
| Database entities | `sql` (SQLite), `postgres` |
| Multi-step process with undo, waits, retries - in-process | `steps` |
| Docs or articles in `.mdx`, in a `web` app | `mdx` |
| Emails, on `dom` | `email` |
| Form, table, dialog, select, date components | `ui` (React 19 or `dom`; released separately, no skill - read its README) |
| Component styles | `style()` in `dom`, `web` and `react` (React 19) |
| Commands, `.env` access | `cli`, `env` |
| Seeing live state while debugging | `inspect` |

Limits and trade-offs of each: `https://expressive.dev/llm/stack.md`.
