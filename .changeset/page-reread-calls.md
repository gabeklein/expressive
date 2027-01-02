---
"@expressive/dev": patch
---

In dev, a call or entity a script page imports no longer answers 404 to a request made just after an edit, while the page is read again. A page in a plugin's own file type, such as `.mdx`, can still miss briefly.
