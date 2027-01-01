---
"@expressive/rpc": patch
"@expressive/dev": patch
---

Run an index's re-exported default as its folder's gate. Under the `rpc()` plugin `export { default } from` left the folder open with no error, and importing a gate to export it was refused. A gate that loads as anything but a function or class now refuses its folder's calls, also in a built `/dev` app, where one loaded as `undefined` left `api/` open. An index whose `export *` leaves out a default from outside the folder fails.
