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

  const added = await output.textContent();

  await click("Add");
  await expect(output).not.toHaveText(added!);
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

test("gives an entity a server function returns as the client's class, writable through it", async ({ page, open }) => {
  await open("/journal");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator("output")).toHaveText(/^Entry: Dune/);
  await page.getByRole("button", { name: "Latest" }).click();
  await expect(page.locator("output")).toHaveText("An entry: Persuasion (same)");
});

test("loads a relation whose class no page names", async ({ page, open }) => {
  await open("/journal");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator("#root p")).toHaveText("Entry: Dune");
  await page.getByRole("button", { name: "Shelve" }).click();
  await expect(page.locator("aside")).toHaveText("Novels");
});

test("lists a many relation and adds to it", async ({ page, open }) => {
  await open("/journal");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator("#root p")).toHaveText("Entry: Dune");
  await page.getByRole("button", { name: "Shelve" }).click();
  await expect(page.locator("ol li")).toHaveText(["Dune"]);
  await page.getByRole("button", { name: "Fill" }).click();
  await expect(page.locator("ol li")).toHaveText(["Dune", "Ulysses"]);
  await expect(page.locator("output")).toHaveText("2 on the shelf");
});

test.describe("a class no rule covers", () => {
  test.use({ thrown: ["Sealed was refused by its server as it was imported: Type Sealed is not served by this connection."] });

  test("is refused, and reported as its module loads", async ({ page, open }) => {
    await open("/journal");
    await page.getByRole("button", { name: "Sealed" }).click();

    await expect(page.locator("output")).toHaveText("Refused: Type Sealed is not served by this connection.");
  });
});

test.describe("a class behind a gate", () => {
  test.use({ thrown: ["Author was refused by its server as it was imported: Admins only."] });

  test("is reached through a class that leads to it by its own rule, and called itself only past the gate", async ({ page, open, context, baseURL }) => {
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
    await expect(output).toHaveText("Emma by Ann; Dune by Ann (Admins only.)");

    await click("Sign");
    await expect(page.locator("footer")).toHaveText("by Ann");

    await context.addCookies([{ name: "admin", value: "root", url: baseURL! }]);
    await click("Bylines");
    await expect(output).toHaveText("Emma by Ann; Dune by Ann (1 on file)");
  });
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

  expect((await request.get("/api/journal/entry")).status()).toBe(405);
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
