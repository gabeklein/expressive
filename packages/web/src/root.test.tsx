// @vitest-environment happy-dom
// @vitest-environment-options { "url": "http://localhost/" }

import { render } from "@expressive/dom";
import { afterEach, expect, it, vi } from "vitest";

import { NotFound, Router } from ".";
import { Root } from "./root";

afterEach(() => vi.restoreAllMocks());

const show = async (page: () => unknown) => {
  const Page = page as () => null;

  render(<Router><Root><Page /></Root></Router>, document.body);
  await vi.waitFor(() => expect(document.querySelector("h1")).not.toBeNull());

  return () => document.querySelector("h1")!.textContent;
};

it("will show a 404 where a page throws NotFound", async () => {
  const title = await show(() => {
    throw new NotFound();
  });

  expect(title()).toBe("404 - Not found");
});

it("will log an error nothing caught, name it in dev, and render again on retry", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const error = new Error("broke");
  let broken = true;

  const title = await show(() => {
    if (broken) throw error;
    return <h1>page</h1>;
  });

  expect(title()).toBe("Something went wrong");
  expect(document.body.textContent).toContain("broke");
  expect(log.mock.calls).toEqual([[error]]);

  broken = false;
  document.querySelector("button")!.click();
  await vi.waitFor(() => expect(title()).toBe("page"));
});
