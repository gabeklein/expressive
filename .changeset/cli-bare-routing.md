---
'@expressive/cli': minor
---

Help and usage errors no longer start Models held in plain fields at any depth - each class on the path is read from a bare instance first. `parse` and `valid` see only the value. Each class on the path is constructed twice per run, so keep side effects in `new()` or `run()`.

`help` for a shared command's member works with arguments after `--`.

Breaking: `run()` returning anything but nothing, a boolean or an exit code is an error instead of being printed.
