import { expect, test } from "./fixture";

test("loads a page whose _ modules' calls its folder's gate refuses", async ({ page, open }) => {
  await open("/vault");

  await page.getByRole("button", { name: "Enter" }).click();
  await expect(page.locator("output")).toHaveText("The vault is shut.");

  await page.getByRole("button", { name: "Total" }).click();
  await expect(page.locator("output")).toHaveText("The vault is shut.");
});

test("answers the folder's own calls and a named module's once the gate admits the visitor", async ({ page, context, baseURL, open }) => {
  await context.addCookies(["vault=open", "who=ada"].map(pair => ({ name: pair.split("=")[0], value: pair.split("=")[1], url: baseURL! })));
  await open("/vault");

  await page.getByRole("button", { name: "Enter" }).click();
  await expect(page.locator("output")).toHaveText("Welcome to the vault, ada");

  await page.getByRole("button", { name: "Total" }).click();
  await expect(page.locator("output")).toHaveText("42");
});

test("never serves a _ module's source or its helper", async ({ request }) => {
  for (const path of ["/app/(vault)/_/greet.ts", "/app/(vault)/_/index.ts?raw", "/app/(vault)/_ledger.ts?raw"]) expect([path, (await request.get(path)).status()]).toEqual([path, 404]);
});
