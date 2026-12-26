<h1 align="center">@expressive/app</h1>

<p align="center">
  MVC-native JSX rendering for NativeScript apps.
</p>

---

`@expressive/app` renders Expressive MVC components to NativeScript views - the native counterpart of `@expressive/dom`.

```bash
npm install @expressive/mvc @expressive/app @nativescript/core
```

```jsonc
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@expressive/app"
  }
}
```

```tsx
import { Component } from '@expressive/mvc';
import { run } from '@expressive/app';

class Counter extends Component {
  count = 0;

  render() {
    return (
      <stackLayout>
        <label>Count: {this.count}</label>
        <button onTap={() => this.count++}>Increment</button>
      </stackLayout>
    );
  }
}

run(<Counter />);
```

Add `expressive(webpack)` from `@expressive/app/webpack` to the app's `webpack.config.js` for TSX and hot reload. Usage and conventions: [skills/expressive-app/SKILL.md](skills/expressive-app/SKILL.md).
