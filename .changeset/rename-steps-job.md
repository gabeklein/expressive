---
"@expressive/job": minor
---

`@expressive/steps` is now `@expressive/job`, and its class `Steps` is now `Job`: an instance is one job that has steps, and each execution of it is a run. Behavior and every other name - `run`, `then`, `before`, `after`, `wait` - are unchanged. There is no alias; `@expressive/steps` gets no further releases.

To migrate:

- Swap the dependency and import path: `@expressive/steps` becomes `@expressive/job`.
- `extends Steps` becomes `extends Job`, and `Steps.X` becomes `Job.X` - `Job.Entry`, `Job.Status`, `Job.Aborted` and the rest.
- The agent skill is at `node_modules/@expressive/job/skills/expressive-job/SKILL.md`.
