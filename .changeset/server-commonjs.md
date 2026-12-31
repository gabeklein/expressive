---
"@expressive/dev": patch
"@expressive/web": patch
---

A build runs in a project whose `package.json` says `"type": "commonjs"`, as `npm init -y` now writes. Pages failed to prerender with `Unexpected token 'export'`, and `node dist/server/index.js` with `Unexpected token 'import'`. The server build now writes its own `dist/server/package.json`.
