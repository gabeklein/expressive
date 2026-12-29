import { afterEach, expect, it, vi } from "vitest";

import { Router } from "./router";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("will move without history where there is no window", async () => {
  const router = Router.new();

  router.go("/next?q=1");
  await Promise.resolve();

  expect(router.path).toBe("/next");
  router.set(null);
});

it("will push history in a browser", async () => {
  const pushState = vi.fn();

  vi.stubGlobal("window", { location: { pathname: "/", search: "", hash: "" }, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal("history", { pushState, replaceState: vi.fn() });

  const router = Router.new();

  router.go("/next");
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(pushState).toHaveBeenCalledWith(null, "", "/next");
  expect(router.path).toBe("/next");
  router.go("/blog/new");
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(router.path).toBe("/blog/new");
  router.set(null);
});

it("will keep history without a window where the host says its app is live", async () => {
  vi.stubGlobal(Symbol.for("@expressive/dev#live") as unknown as string, () => router.path);

  const router = Router.new();
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  router.go("/next");
  await settle();
  expect(router.path).toBe("/next");
  router.back();
  await settle();
  expect(router.path).toBe("/");
  router.query.set("q", "1");
  await settle();
  router.back();
  await settle();
  expect(router.url).toBe("/");
  router.set(null);
});
