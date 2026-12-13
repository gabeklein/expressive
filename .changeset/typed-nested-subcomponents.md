---
'@expressive/jsx': patch
---

A `_Name` subcomponent key nested in a rule, condition or subcomponent body, or in a pack's `use()` rules, is now a type error. At runtime these either throw or are misread as a rule.
