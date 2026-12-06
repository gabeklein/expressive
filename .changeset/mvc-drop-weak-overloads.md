---
"@expressive/mvc": minor
---

Breaking: three instance overloads are removed. `get(Type, callback, downstream?)` is gone - watch with the `get(Type, callback)` instruction, or `Context.get(model).get(Type, callback, downstream)` outside a class. `get(key, required?)` is gone - read untracked with `this.is.key`; to check for a value without suspending, declare the field `set(factory, false)` or catch the thrown promise. `set(key, config)` is gone, with the `Model.Define` type - use a `map()` field for dynamic keys.
