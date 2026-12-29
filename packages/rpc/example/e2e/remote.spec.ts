import { expect, test, type Page } from "@playwright/test";

test("will stand in for a class another package holds on the server", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in as admin" }).click();
  await page.getByRole("button", { name: "Jot a note" }).click();

  await expect(page.locator("#noted")).toHaveText(/^- Remember #\d+$/);

  await page.getByRole("button", { name: "Notes", exact: true }).click();

  await expect(page.locator("#noted")).toHaveText(/^\d+: - Remember #1/);
  await expect(page.getByRole("alert")).toBeEmpty();
});

test("will give an instance a call returns as the client's class", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in as admin" }).click();
  await page.getByRole("button", { name: "Jot a note" }).click();
  await expect(page.locator("#noted")).toContainText("Remember");
  await page.getByRole("button", { name: "Newest note" }).click();

  await expect(page.locator("#noted")).toHaveText("a note, dated: Remember");
});

test("will run the folder's gate before the class answers", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in as alice" }).click();
  await page.getByRole("button", { name: "Jot a note" }).click();

  await expect(page.getByRole("alert")).toHaveText("Forbidden HttpError: Admins only.");
});

function sourcesOf(page: Page) {
  const sources: string[] = [];

  page.on("response", async response => {
    if (/\.(js|ts)(\?|$)/.test(response.url())) sources.push(await response.text().catch(() => ""));
  });

  return () => sources.join("\n");
}

test("will load the package's rpc-runtime for the class, and none of its server entry", async ({ page, request }) => {
  const sources = sourcesOf(page);

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in as admin" }).click();
  await page.getByRole("button", { name: "Jot a note" }).click();
  await expect(page.locator("#noted")).toContainText("Remember");

  expect(sources()).toContain("static client");
  expect(sources()).not.toContain("server only");
  expect(sources()).not.toContain("static server");
  expect((await request.get("/admin/notes/note")).status()).toBe(405);
});

test("will leave the page's own import of the package on its normal entry", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Import tally" }).click();

  await expect(page.locator("#noted")).toHaveText("tally, imported here, serves");
});

test("will throw an error class of a package with no rpc-runtime by name, the package left on the server", async ({ page }) => {
  const sources = sourcesOf(page);

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in as admin" }).click();
  await page.getByRole("button", { name: "Overdraw" }).click();

  await expect(page.getByRole("alert")).toHaveText("Overdrawn: Nothing left to draw.");
  expect(sources()).not.toContain("ledger internals");
  expect(sources()).not.toContain("LedgerError");
});

test("will throw an error class whose base the package's rpc-runtime leaves out by name, as any package's", async ({ page }) => {
  const sources = sourcesOf(page);

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in as admin" }).click();
  await page.getByRole("button", { name: "Fill the notes" }).click();

  await expect(page.getByRole("alert")).toHaveText("Full: No room for another note.");
  expect(sources()).not.toContain("TallyError");
});
