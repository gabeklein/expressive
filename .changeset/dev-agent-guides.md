---
"@expressive/dev": minor
---

`expressive dev` offers to tell a project's coding agents where Expressive's guides are. Where no `AGENTS.md`, `CLAUDE.md` or installed `expressive` skill points to them, it asks at each start, until answered yes or no, whether to add a note to `AGENTS.md`. Without a terminal or an answer it changes nothing and prints the guide to read first. A no is remembered and stops both. In CI it does neither.
