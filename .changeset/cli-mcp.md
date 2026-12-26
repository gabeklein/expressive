---
'@expressive/cli': minor
---

Add `--mcp` to every command: it serves the routed command and every command below it as MCP tools over stdio, with a JSON Schema built from each command's inputs. A single file ending in `main(import.meta, Type)` is both a CLI and an MCP server.

Breaking: `--mcp` is reserved, so a flag, opt or list field named `mcp` throws.

Breaking: `run()` returning anything but nothing, a boolean or an exit code is an error instead of being printed.

Help and usage errors no longer start Models held in plain fields at any depth - each class on the path is read from a bare instance first. `parse` and `valid` see only the value.
