import { expect, test } from "@playwright/test";

test("will stand in for a class another package holds on the server", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in as admin" }).click();
  await page.getByRole("button", { name: "Jot a note" }).click();

  await expect(page.locator("#noted")).toHaveText(/^- Remember #\d+$/);

  await page.getByRole("button", { name: "Notes", exact: true }).click();

  await expect(page.locator("#noted")).toHaveText(/^\d+: - Remember #1/);
  await expect(page.getByRole("alert")).toBeEmpty();
});

test("will run the folder's gate before the class answers", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in as alice" }).click();
  await page.getByRole("button", { name: "Jot a note" }).click();

  await expect(page.getByRole("alert")).toHaveText("Forbidden HttpError: Admins only.");
});

test("will keep the class's own code on the server", async ({ page, request }) => {
  const sources: string[] = [];

  page.on("response", async response => {
    if (/\.(js|ts)(\?|$)/.test(response.url())) sources.push(await response.text().catch(() => ""));
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in as admin" }).click();
  await page.getByRole("button", { name: "Jot a note" }).click();
  await expect(page.locator("#noted")).toContainText("Remember");

  expect(sources.join("\n")).toContain("static remote");
  expect(sources.join("\n")).not.toContain("server only");
  expect(sources.join("\n")).not.toContain("static serve");
  expect((await request.get("/admin/notes/Note")).status()).toBe(405);
});
