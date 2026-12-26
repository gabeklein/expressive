import { expect, test } from "./fixture";

test("keeps a class module a page and an api route share whole on the server", async ({ page, request }) => {
  await page.goto("/kept");
  await expect(page.locator("h1")).toHaveText("Kept");

  expect(await (await request.get("/api/kept")).json()).toEqual({ known: true });
});
