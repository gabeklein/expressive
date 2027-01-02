---
"@expressive/dev": minor
"@expressive/web": minor
---

Give the client one copy of `@expressive/rpc` where an app installs its own beside the one the host needs, and warn when their versions differ. `configure()` in the app's copy had no effect on the calls, which went through the other. Server code importing a second copy is refused, naming both versions and where they are, as its errors and `Current` would not be the host's.
