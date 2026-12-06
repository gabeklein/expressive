---
"@expressive/mvc": minor
---

Breaking: three instance overloads are removed. `get(Type, callback, downstream?)` is gone - watch with the `get(Type, callback)` instruction (`get(Type, true, callback)` below), or `Context.get(model).get(Type, callback, downstream)` outside a class. `get(key, required?)` is gone - read untracked with `this.is.key`; to check for a value without suspending, declare the field `set(factory, false)` or catch the thrown promise; for an original method, `unbind(this.method)`. `set(key, config)` is gone, with the `Model.Define` type and writing past a setter - use a `map()` field for dynamic keys. Leftover untyped calls throw.
