/** @jsxImportSource @expressive/dom */

import { renderToString } from "@expressive/dom/server";
import { Route, Redirect as RouterRedirect } from "@expressive/url";
import type { Component } from "@expressive/mvc";
import { afterEach, expect, it, vi } from "vitest";

import { NotFound, Redirect } from "@expressive/rpc";
import { catches } from "./route";
import { Router } from "./router";

type Load = (source: { default?: unknown }, file: string, used?: Set<string>, bound?: undefined, rest?: boolean, names?: string[]) => typeof Route;

const load = (Router as unknown as Record<symbol, Load>)[Symbol.for("@expressive/dev#route")];
const files = (Router as unknown as Record<symbol, <T>(tree: T) => T>)[Symbol.for("@expressive/dev#files")];

afterEach(() => {
  vi.restoreAllMocks();
});

const serve = (path: string, Page: unknown, own?: unknown) => {
  let router: Router | undefined;
  const stop = Router.on({ setup(self) { router = self; } });

  return renderToString(
    <Router path={path}>
      {files(
        <Route as={own ? load({ default: own }, "app/index.tsx") : undefined}>
          <Route to="page" as={load({ default: Page }, "app/(page).tsx")} />
          <Route to="next" as={() => <p>next</p>} />
        </Route>
      )}
    </Router>
  ).then(output => ({ ...output, path: router!.path })).finally(stop);
};

it("will build and render a route class on the server", async () => {
  const effect = vi.fn();

  class Page extends Route {
    protected new() {
      effect();
    }

    render() {
      return <h1>served</h1>;
    }
  }

  const { html } = await serve("/page", Page);

  expect(html).toContain("<h1>served</h1>");
  expect(effect).toHaveBeenCalled();
});

it("will follow a local Redirect on the server, rejecting one to another origin", async () => {
  class Local extends Route {
    render(): never {
      throw new Redirect("/next");
    }
  }

  class Routed extends Route {
    render(): never {
      throw new RouterRedirect("/next");
    }
  }

  class Away extends Route {
    render(): never {
      throw new Redirect("https://elsewhere.test/");
    }
  }

  expect(await serve("/page", Local)).toMatchObject({ path: "/next" });
  expect(await serve("/page", Routed)).toMatchObject({ path: "/next" });
  await expect(serve("/page", Away)).rejects.toThrow("https://elsewhere.test/");
});

it("will leave an error to the server render, even under a catch()", async () => {
  class Frame extends Route {
    catch() {}

    render() {
      return <>{this.children}</>;
    }
  }

  await expect(serve("/page", () => { throw new NotFound("gone"); }, Frame)).rejects.toThrow("gone");
});

it("will hand an error to catch() without a window where the host says its app is live", async () => {
  const live = Symbol.for("@expressive/dev#live");
  const caught = vi.fn();

  class Frame extends Route {
    catch(error: Error) {
      caught(error.message);
      throw error;
    }

    render() {
      return <>{this.children}</>;
    }
  }

  Object.assign(globalThis, { [live]: () => "/page" });

  try {
    await expect(serve("/page", () => { throw new NotFound("gone"); }, Frame)).rejects.toThrow("gone");
    expect(caught).toHaveBeenCalledWith("gone");
  } finally {
    delete (globalThis as Record<symbol, unknown>)[live];
  }
});

it("will not warn of a frame without its children on the server", async () => {
  const warn = vi.spyOn(console, "warn");

  class Frame extends Route {
    Frame() {
      return <nav>frame</nav>;
    }
  }

  expect((await serve("/page", () => <h1>page</h1>, Frame)).html).toContain("<nav>frame</nav>");
  expect(warn).not.toHaveBeenCalled();
});

it("will leave an error to the routes above a plain router Route", () => {
  expect(catches(Route.new(), new NotFound())).toBe(false);
});

it("will leave setting params in place to the router on a code route", async () => {
  let router: Router | undefined;
  let path: string | undefined;
  let saved: Promise<void> | undefined;
  const stop = Router.on({ setup(self) { router = self; } });
  const Plain = () => {
    const route = Route.get();

    if (!path) {
      route.go({ id: "2" });
      path = router!.path;
      saved = Promise.resolve<string | void>(undefined).then(to => route.go(to));
    }

    return <p>plain</p>;
  };

  await renderToString(
    <Router path="/plain/1">
      <Route to="plain/:id" as={Plain} />
    </Router>
  ).finally(stop);

  await saved;
  expect(path).toBe("/plain/2");
});

it("will give a folder's params to its match, which mvc computes after setup and before `is`", async () => {
  const own = (route: Route) => Object.getOwnPropertyDescriptor(route.is, "match");
  const order: string[] = [];
  const seen: unknown[] = [];
  const stop = Route.on({
    setup(self) {
      order.push(`setup ${!!own(self)}`);
    },
  });

  Route.new({ is: (route: Route) => void order.push(`is ${typeof own(route)?.get}`) } as {});
  stop();
  expect(order, "mvc installs getters at another point - folder() in route.tsx replaces `match` as `is` runs").toEqual(["setup false", "is function"]);

  const Read = () => {
    seen.push(Route.get().parent!.match);
    return <p>notes</p>;
  };

  await renderToString(
    <Router path="/7/notes">
      {files(<Route><Route to=":id"><Route to="notes" as={Read} /></Route></Route>)}
    </Router>
  );

  expect(seen).toEqual([{ id: "7" }]);
});

it("will export the router's own Route, and change it only once routes are generated", async () => {
  vi.resetModules();

  const url = await import("@expressive/url");
  const on = vi.spyOn(url.Route, "on");
  const members = Object.getOwnPropertyNames(url.Route.prototype);
  const dev = await import("../index");

  expect(dev.Route).toBe(url.Route);
  expect(on).not.toHaveBeenCalled();
  expect(Object.getOwnPropertyNames(url.Route.prototype)).toEqual(members);

  (dev.Router as unknown as Record<symbol, (tree: unknown) => void>)[Symbol.for("@expressive/dev#files")](null);

  expect(Object.getOwnPropertyNames(url.Route.prototype)).toEqual([...members, "reset"]);
});

it("will load beside a copy that has made a Route, and follow a redirect", async () => {
  vi.resetModules();

  const url = await import("@expressive/url");

  url.Route.new();

  const { Router } = await import("./router");
  const { renderToString } = await import("@expressive/dom/server");
  const files = (Router as unknown as Record<symbol, <T>(tree: T) => T>)[Symbol.for("@expressive/dev#files")];
  const Away = (): never => { throw new url.Redirect("/next"); };

  const { html } = await renderToString(
    <Router path="/page">
      {files(<url.Route><url.Route to="page" as={Away} /><url.Route to="next" as={() => <p>next</p>} /></url.Route>)}
    </Router>
  );

  expect(html).toContain("<p>next</p>");
});

it("will serve the pages a Route keeps as it is built, and a 404 for one it withholds", async () => {
  class Docs extends Route {
    pages?: string[] = ["a", "admin"];

    protected new() {
      this.pages = ["a"];
    }

    Frame(props: { children?: Component.Node }) {
      return <main>{props.children}</main>;
    }
  }

  const serve = (path: string) => renderToString(
    <Router path={path}>
      {files(
        <Route>
          <Route to="docs" as={load({ default: Docs }, "app/(docs)/index.tsx")}>
            <Route to="a" as={() => <h1>a</h1>} />
            <Route to="admin" as={() => <h1>secret</h1>} />
            <Route none as={() => { throw new NotFound(); }} />
          </Route>
        </Route>
      )}
    </Router>
  );

  expect((await serve("/docs/a")).html.replace(/<!--.*?-->/g, "")).toContain("<main><h1>a</h1></main>");
  await expect(serve("/docs/admin")).rejects.toBeInstanceOf(NotFound);
});

it("will keep what a placing layout's document leaves to its body inside it", async () => {
  const serve = (Frame: Route["Frame"]) => {
    const Site = class extends Route {};

    Site.prototype.Frame = Frame;

    return renderToString(
      <Router path="/nowhere">
        <Route as={load({ default: Site }, "app/index.tsx", undefined, undefined, false, ["a"])}>
          <Route to="a" as={() => <h1>a</h1>} />
          <Route none as={() => { throw new NotFound(); }} />
        </Route>
      </Router>,
      { shell: "only" },
    );
  };

  await expect(serve(({ children }) => <html lang="fr"><head /><body><Route to="a" />{children}</body></html>)).resolves.toMatchObject({ shell: { html: ` lang="fr"` } });
  await expect(serve(({ children }) => <html><Route to="a" />{children}</html>)).rejects.toBeInstanceOf(NotFound);
});

it("will not mount the routes of a folder the path is not in", async () => {
  const mounted: unknown[] = [];
  const stop = Route.on({ setup(self) { mounted.push(self.props.to); } });

  await renderToString(
    <Router path="/a">
      {files(
        <Route>
          <Route to="a" as={() => <p>a</p>} />
          <Route to="b"><Route to=":id" as={() => <p>b</p>} /></Route>
        </Route>
      )}
    </Router>
  ).finally(stop);

  expect(mounted).toEqual([undefined, "a", "b"]);
});
