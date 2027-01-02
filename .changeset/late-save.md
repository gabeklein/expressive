---
"@expressive/orm": patch
---

On a page, a save answered late no longer takes back a newer change. Each answer carried the whole row and was applied as it came, so of two quick saves to different fields - a status, then a priority - the first answer arriving last showed the old priority until a reload. A field now keeps its own latest save, and everything else, such as `date.updated()`, follows the latest request. The same holds for a read that was sent before a save and answered after it. A column the server sets follows the save sent last, not the one the server took last.
