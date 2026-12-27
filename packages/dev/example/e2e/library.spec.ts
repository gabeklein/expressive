import { expect, test } from "./fixture";

test("adds and lists rows of a server module's class through a client subclass", async ({ page, open }) => {
  const output = page.locator("output");

  await open("/library");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(output).toHaveText(/^Shelved: Dune #\d+$/);

  await page.getByRole("button", { name: "List" }).click();
  await expect(output).toHaveText(/^Shelved: Dune(; Shelved: Dune)*$/);
});

test("answers a class behind a folder's gate once it admits the visitor, and its refusal as any call's", async ({ page, context, baseURL, open }) => {
  const output = page.locator("output");
  const pass = (value: string) => context.addCookies([{ name: "gate", value, url: baseURL! }]);

  await pass("banned");
  await open("/library");
  await page.getByRole("button", { name: "Rare" }).click();
  await expect(output).toHaveText("Banned from the gate.");

  await pass("ada");
  await page.getByRole("button", { name: "Rare" }).click();
  await expect(output).toHaveText(/^Rare: Folio #\d+$/);
});

test("keeps the class's own code on the server", async ({ page, open, request }) => {
  const sources: string[] = [];

  page.on("response", async response => {
    if (/\.(js|tsx?)(\?|$)/.test(response.url())) sources.push(await response.text().catch(() => ""));
  });

  await open("/library");
  await page.getByRole("button", { name: "List" }).click();
  await expect(page.locator("output")).toHaveText(/^(Shelved: |$)/);
  await page.waitForLoadState("networkidle");

  expect(sources.join("\n")).toContain("static client");
  expect(sources.join("\n")).not.toContain("kept on the server");
  expect(sources.join("\n")).not.toContain("static server");
  expect((await request.get("/api/library/Book")).status()).toBe(405);
});
