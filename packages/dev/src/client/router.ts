import { Model, type Component } from "@expressive/mvc";
import { BrowserRouter, Route, Router as Memory } from "@expressive/url";
import { NotFound, Redirect } from "@expressive/rpc";

import { calledAt } from "./call";
import { catches, files, hostOf, load, rendering, report, resolved, updated } from "./route";

declare module "@expressive/url" {
  /**
   * A file exporting a class that extends this is a route of the app - the hooks below are its content, around the routes below it.
   *
   * Override `render()` to route by hand - `this.children` is the matched file route below, empty at its own path.
   * A `[name]` folder or file on its path is a URL param it takes as a field of that name: `""` or `0` required,
   * another string or number the bare path's default, `[] as string[]` the rest of the path. The URL fills them
   * before `new()`; a change rebuilds the route.
   * `fallback` and `catch()` cover its data, guards and the routes below - not its own code load.
   */
  interface Route {
    /**
     * The files and folders routed below, by name and in order - in place of what their own names route.
     *
     * Takes in plain names: `"setup"` is `setup.tsx`, `(setup).tsx`, `setup.mdx` or a folder; a param is `"[id]"`.
     * An `.mdx` page or a `(name)` left out fails generation. The folder's index is never listed.
     * Generation reads the initial value. Set it later to reorder or withhold pages - a name not there at first is an error, raised as the change applies.
     * Only on the Route a file exports, as are the hooks below.
     */
    pages?: string[];

    /** Wraps what the level shows - `children` is what the route resolved to: its `Index`, the matched file route below, or its `Default`. */
    Frame?(props: { children?: Component.Node }): Component.Node;

    /** Content at the route's own path - a leaf's whole page. */
    Index?(): Component.Node;

    /**
     * What the route shows where nothing below it matches, inside its `Frame` - `path` is the unmatched rest.
     *
     * Declaring it claims every path below the route. Without it the route above answers.
     */
    Default?(props: { path: string }): Component.Node;

    /** Shown while what `Frame` wraps suspends, inside it - and in place of the route while its own data does, unless `fallback` is set. */
    Fallback?(): Component.Node;

    /** Shown for an error below in place of the route, until the path changes or `reset()`. Unused where the class declares `catch()`. */
    Catch?(props: { error: Error }): Component.Node;

    /**
     * Build a file's Route again where it stands, as if navigated to afresh.
     *
     * Override to refresh in place, or to work first and call `super.reset()`. Does nothing on a Route rendered in code.
     */
    reset(): void;

    /**
     * Navigate relative to this Route, or move through history by a number of entries.
     *
     * A string resolves against its anchor - below a path that left out a default, the default fills in.
     * An object sets this route's own param in place - on a `[name]` route, that name, its default filled. An override receives the path it makes.
     * A falsy `to` does nothing.
     */
    go(to: string | number | Record<string, string | number | string[]> | false | null | void, replace?: boolean): void;
  }
}

/** The app's `BrowserRouter` - `Router.get().navigating` is true while a navigation holds the current page. */
export class Router extends BrowserRouter {
  protected new() {
    const stop = Model.on({
      catch(this: Model, error, kind, key) {
        if (kind !== "setup") return error;
        const host = hostOf(this);
        if (host && !host.matched) return;
        if (!(error instanceof Redirect || error instanceof NotFound || (host && key === undefined))) return host ? undefined : error;
        let route = this instanceof Route ? this : this.get(Route, false);
        if (route && !route.matched) return;
        if (!(error instanceof Redirect)) while (route && !catches(route, error)) route = route.parent;
        if (!route || route.router.is !== router) return error;
        if (error instanceof Redirect) void Promise.resolve(route.catch(error)).catch(console.error);
        else report(route, error as Error);
      },
    });
    const router = this.is;
    const browser = typeof window != "undefined" || rendering();
    const release = browser ? super.new() : (Reflect.get(Memory.prototype, "new", this) as () => void).call(this);
    return () => { stop(); release?.(); };
  }

  resolve(route: Route, url: string) {
    return resolved(route, url, super.resolve(route, url));
  }

  protected next(url: string, replace?: boolean) {
    if (rendering()) return Promise.resolve(this.locate(url));

    return super.next(url, replace);
  }
}

Object.defineProperty(Router, Symbol.for("@expressive/dev#route"), { value: load });
Object.defineProperty(Router, Symbol.for("@expressive/dev#files"), { value: files });
Object.defineProperty(Router, Symbol.for("@expressive/dev#call"), { value: calledAt });
Object.defineProperty(Router, Symbol.for("@expressive/dev#updated"), { value: updated });
