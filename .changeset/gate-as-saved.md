---
"@expressive/dev": patch
---

In dev, a request right after a gate is edited runs the gate as saved. Before the file watcher reported the save, it ran the old gate, which could let in what the new one refuses.
