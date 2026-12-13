/** @jsxImportSource @expressive/dev */

import { renderToString } from "@expressive/dom/server";
import { Redirect as RouterRedirect } from "@expressive/router";
import { afterEach, expect, it, vi } from "vitest";

import { NotFound, Redirect } from "@expressive/rpc";
import { Route } from "./route";
import { Router } from "./router";

type Load = (source: { default?: unknown }, file: string) => typeof Route;

const load = (Route as unknown as Record<symbol, Load>)[Symbol.for("@expressive/dev#route")];

afterEach(() => {
  vi.restoreAllMocks();
});

const serve = (path: string, Page: unknown, own?: unknown) => {
  let router: Router | undefined;
  const stop = Router.on({ setup(self) { router = self; } });

  return renderToString(
    <Router path={path}>
      <Route as={load({ default: own ?? ((props: { children?: unknown }) => props.children) }, "app/index.tsx")}>
        <Route to="page" as={load({ default: Page }, "app/(page).tsx")} />
        <Route to="next" as={() => <p>next</p>} />
      </Route>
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

it("will not warn of a frame without its children on the server", async () => {
  const warn = vi.spyOn(console, "warn");

  class Frame extends Route {
    protected Layout() {
      return <nav>frame</nav>;
    }
  }

  expect((await serve("/page", () => <h1>page</h1>, () => <nav>frame</nav>)).html).toContain("<nav>frame</nav>");
  expect((await serve("/page", () => <h1>page</h1>, Frame)).html).toContain("<nav>frame</nav>");
  expect(warn).not.toHaveBeenCalled();
});
