# @expressive/env

Typed `.env` files: `env.NAME` in code, and a command to list, check and edit keys without printing their values.

```bash
npm install @expressive/env @expressive/mvc
```

```sh
# .env.example - every key, no secrets

# Postgres connection string, pooled.
DATABASE_URL=
```

```ts
import { env } from "@expressive/env";

const db = connect(env.DATABASE_URL);
```

```bash
npx expressive env          # write env.d.ts, which types env, and warn of unset keys
npx expressive env list     # DATABASE_URL  12 chars  .env:1
npx expressive env check    # exit 1 if a key in .env.example is unset or empty, or env.d.ts misses one
```

- `env` reads `process.env` over `.env`, `.env.local`, `.env.[mode]` and `.env.[mode].local`, the files Vite reads. It never writes `process.env`; `register()` does, for dependencies that need it.
- Logging `env` prints no values - its keys do not enumerate.
- `env()` from `@expressive/env/vite` serves the same import to the browser, with only the keys that start with `PUBLIC_`.
- `expressive env write KEY` reads a secret from stdin, so an agent or a script can set one without showing it.

[`@expressive/web`](https://www.npmjs.com/package/@expressive/web) and [`@expressive/dev`](https://www.npmjs.com/package/@expressive/dev) apps have it already, and import `env` from there.

The full guide is `skills/expressive-env/SKILL.md` in this package.
