import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "./fixture";

const THIN = "doesn't run on a client yet";
const KEPT = ["kept on the server"];
const PACKAGE = ["Memory cannot persist", "is fixed by its rule"];

test("inserts, lists, edits and deletes rows of a server module's entity class", async ({ page, open }) => {
  const output = page.locator("output");
  const first = page.locator("#root p");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();

  await open("/journal");
  await expect(first).toHaveText("No entry");

  await click("Add");
  await expect(output).toHaveText(/^Entry: Dune #\d+ dated$/);
  await expect(first).toHaveText("Entry: Dune");

  await click("Add");
  await click("List");
  await expect(output).toHaveText("Entry: Dune; Entry: Dune (same first)");

  await click("Edit");
  await expect(first).toHaveText("Entry: Emma");

  await click("List");
  await expect(output).toHaveText("Entry: Emma; Entry: Dune (same first)");

  await click("Remove");
  await expect(output).toHaveText("1 left");
  await expect(first).toHaveText("No entry");

  await click("List");
  await expect(output).toHaveText("Entry: Dune");
});

test("refuses a class no rule covers", async ({ page, open }) => {
  await open("/journal");
  await page.getByRole("button", { name: "Sealed" }).click();

  await expect(page.locator("output")).toHaveText("Refused: Type Sealed is not served by this connection.");
});

test("runs a Query written on the page, joining a class only inside its gates", async ({ page, open, context, baseURL }) => {
  const output = page.locator("output");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();

  await open("/journal");
  await click("Add");
  await expect(output).toHaveText(/^Entry: Dune/);
  await click("Edit");
  await click("Add");
  await click("Count");
  await expect(output).toHaveText("Counted Dune, Emma");

  await click("Bylines");
  await expect(output).toHaveText("Refused: Author isn't served to this request, so author can't be queried through.");

  await context.addCookies([{ name: "admin", value: "root", url: baseURL! }]);
  await click("Bylines");
  await expect(output).toHaveText("Emma by Ann; Dune by Ann (1 on file)");
});

test("keeps the class on the server", async ({ page, open, request }) => {
  const sources: string[] = [];

  page.on("response", async response => {
    if (/\.(js|tsx?)(\?|$)/.test(response.url())) sources.push(await response.text().catch(() => ""));
  });

  await open("/journal");
  await page.getByRole("button", { name: "List" }).click();
  await expect(page.locator("output")).toHaveText(/^(Entry: |$)/);
  await page.waitForLoadState("networkidle");

  const loaded = sources.join("\n");

  expect(loaded).toContain(THIN);

  for (const kept of KEPT) expect(loaded).not.toContain(kept);

  expect((await request.get("/api/journal/Entry")).status()).toBe(405);
});

test("reports the size of the package in the client build", async ({}, { project, annotations }) => {
  test.skip(project.name != "prod", "the dev server does not bundle");

  const assets = fileURLToPath(new URL("../dist/client/assets", import.meta.url));
  const chunks = readdirSync(assets).filter(file => file.endsWith(".js") && readFileSync(join(assets, file), "utf8").includes(THIN));

  expect(chunks.length).toBeGreaterThan(0);

  for (const file of chunks) {
    const code = readFileSync(join(assets, file), "utf8");

    for (const kept of [...KEPT, ...PACKAGE]) expect(code).not.toContain(kept);

    annotations.push({ type: "size", description: `${file}: ${Buffer.byteLength(code)} bytes minified` });
    console.log(`@expressive/orm in the client build - ${file}: ${Buffer.byteLength(code)} bytes minified`);
  }
});
