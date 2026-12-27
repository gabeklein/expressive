---
"@expressive/dev": patch
---

`expressive dev build` loads the app's route modules once instead of up to seven times across the client, server and prerender builds, so an app with many `.mdx` pages builds in about half the time.
