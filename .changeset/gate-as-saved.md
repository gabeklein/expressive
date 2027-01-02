---
"@expressive/dev": patch
---

In dev, a request is judged by the gates on disk, and by `handle` in `index.ts` as saved, without waiting for the file watcher. Before it reported a save, a request could get past a stricter gate, a gate just added, or one whose imported rule had changed.
