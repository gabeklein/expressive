---
"@expressive/orm": patch
"@expressive/dev": patch
---

A statement refused after its session ended no longer ends the server when nobody awaits it. The built Node server, a `server.ts` using its listener, and `expressive dev` log it instead, naming its class and kind on a SQL driver. Awaiting it still rejects, and any other unhandled rejection is left to the runtime, which by default ends the process.
