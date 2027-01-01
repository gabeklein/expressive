# Code splitting, boundaries, transitions, portals

## Code splitting

A function component returning a promise renders what it resolves to - a module's default export or a component itself (function or Component class): `const Settings = () => import('./Settings')`.

- Its first render suspends on the load; later renders and placements reuse the result without calling it again.
- Attributes pass to, and are typed from, the loaded component.
- It takes no parameters - props never change what loads - and an `async` component that returns JSX fails: load data in a `set(async …)` field.
- Declare it at module scope - one created per render loads every render. There is no `lazy`.
- A failed load rejects to the nearest `catch`; the next render after recovery loads again.

## Boundaries

- A Component supplies a suspense boundary unless `fallback = false`; `fallback` and `catch` are members or attributes - `<Page fallback={<Spinner />} catch={(error, page) => …} />`. An attribute takes precedence over the member and still passes through to a field of that name.
- Function components never own a boundary; `fallback` on them is an ordinary prop. A placed instance (`{page}`) uses its members. `<Component fallback={…}>` adds one explicitly, with or without `for`.
- A suspension or caught error anywhere below replaces the whole boundary with one fallback; its content stays mounted off-document, keeps updating, and reveals at once when every waiting scope renders.
- Suspending destroys nothing. Instances below a boundary - including one that suspends itself - keep their state and retry in place, so an instance may own its loading and error state and suspend in its own `render`. This holds on first mount and in a transition: new content a `pending()` update reveals waits off the page with the instances it created - Components, owned children - while the current screen holds, then commits with it.
- Each instance is created once, its effects run after it reaches the page, and it is destroyed only if a later render drops its position.
- `catch(error, instance)` - member or attribute - handles render failures and retries after it completes (lifecycle failures go to `Model.on({ catch })` instead); until then the boundary holds its fallback, even if state written inside `catch()` would render cleanly. A rejected `catch()` escalates to the next boundary, which holds likewise.
- The retry after `catch()` happens once; a render that fails again keeps the fallback until state it read changes.
- Handled errors are not logged.
- A boundary nested in a hidden one keeps its own state - an inner fallback still showing when the outer hides is still showing when it reveals.
- A portal or head element inside a hidden boundary, or in content a transition holds, stays off the page until that content shows.

## Transitions

```tsx
await pending(() => {
  router.page = 'settings';
});
```

`pending(work)` runs `work` inline and defers subscriber DOM work. If the replacement suspends, the committed range remains until it can complete, through every suspension of the new content unless that has a `fallback` to show; an urgent suspension shows its fallback.

- Its promise resolves after the replacement commits or the affected scope unmounts.
- Scopes one transition updates commit together: if one suspends in its own render, or below a scope that currently renders nothing, none commit until it resolves - a route swap holds the outgoing page, and a guarded child does not render past its suspended guard.
- A suspension found deeper, inside content a scope already shows, holds that scope's range: what the transition adds there - the suspending part and new siblings beside it - waits off the page, and the content it replaces stays. Content it updates in place, in that scope or another, shows its update meanwhile.
- Transitions over separate scopes commit independently; a newer one on the same scope supersedes a held one.

## Portals

`<Portal into={element}>` renders its children into another `Element` or `DocumentFragment` while retaining logical MVC context, ownership and boundaries. `into` also takes a selector (`"#modals"`, `".layer"`), resolved once at mount and again only when the string changes; it throws unless exactly one element matches. Resolve anything else to an element yourself.

```tsx
return <Portal into={document.body}><Dialog /></Portal>;
```
