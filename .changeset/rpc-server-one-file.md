---
"@expressive/rpc": patch
---

The built server is one file again when a server module imports another lazily. A dynamic `import()` in a module under `api/`, or in anything it reaches, used to emit a second file beside `dist/server/index.js`, which a Workers deploy with `no_bundle: true` leaves behind - the call then failed there. The lazy module is now inlined.
