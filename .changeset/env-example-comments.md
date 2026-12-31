---
"@expressive/env": minor
---

Security: `expressive env` takes comments from `.env.example` alone. It copied those in `.env` and the other local files into `env.d.ts`, which is meant for git - an old password noted above a key went with them. Nor does a line of an unquoted multi-line value now pass for a key, as `"private_key": "…="` did.

Move a comment you want on hover to `.env.example`. Look over a committed `env.d.ts` for text which came from a local file.
