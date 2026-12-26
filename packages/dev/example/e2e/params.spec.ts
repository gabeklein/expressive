import { expect, test } from "./fixture";

test("reads three levels of params, the page below taking its ancestors' as props", async ({ page, open }) => {
  await open("/org/acme/staff/team/core/member/bob");
  await expect(page.getByRole("heading")).toHaveText("bob of team core at acme");

  await open("/org/acme/staff/team/core");
  await expect(page.getByRole("heading")).toHaveText("Team core");
});

test("serves a defaulted param's bare path, and fills the default for a relative link", async ({ page, open }) => {
  await open("/space");
  await expect(page.getByRole("heading")).toHaveText("Space LOBBY");

  await page.getByRole("link", { name: "Notes" }).click();
  await expect(page).toHaveURL("/space/lobby/notes");
  await expect(page.getByRole("heading")).toHaveText("Notes for lobby");

  await open("/space/deck");
  await expect(page.getByRole("heading")).toHaveText("Space DECK");
});

test("converts a number param, and 404s when it isn't one", async ({ page, open }) => {
  await open("/issue/7");
  await expect(page.getByRole("heading")).toHaveText("Issue 7 is a number");

  await open("/issue/seven");
  await expect(page.getByRole("heading")).toHaveText("404");

  await open("/issue");
  await expect(page.getByRole("heading")).toHaveText("404");
});

test("keeps the previous params on screen until the next param's default is built", async ({ page, open }) => {
  await open("/hall/1");
  await expect(page.getByRole("heading")).toHaveText("Hall 1 of 1");

  await page.evaluate(() => {
    const seen: string[] = ((window as any).seen = []);
    new MutationObserver(() => seen.push(document.querySelector("h1")?.textContent ?? "")).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page.getByRole("link", { name: "Hall 2" }).click();
  await expect(page.getByRole("heading")).toHaveText("Hall 2 of 2");

  expect(await page.evaluate(() => (window as any).seen)).not.toContain("Hall 2 of 1");
});

test("answers a page whose number param isn't one with a 404", async ({ request }) => {
  const html = { headers: { accept: "text/html" } };

  expect((await request.get("/issue/7", html)).status()).toBe(200);
  expect((await request.get("/issue/seven", html)).status()).toBe(404);
});

test("hands an api/ route its [name] params on this", async ({ request }) => {
  expect(await (await request.get("/api/page")).json()).toEqual({ page: 1 });
  expect(await (await request.get("/api/page/3")).json()).toEqual({ page: 3 });
  expect((await request.get("/api/page/three")).status()).toBe(404);
});

test("renders a function index as its folder's page alone, its detail and the pages below without it", async ({ page, open }) => {
  await open("/order");
  await expect(page.getByRole("heading")).toHaveText("Orders");

  await page.getByRole("link", { name: "Order 7" }).click();
  await expect(page.getByRole("heading")).toHaveText("Order 7");

  await page.getByRole("link", { name: "Items" }).click();
  await expect(page.getByRole("heading")).toHaveText("Items of order 7");

  await open("/order/7");
  await page.getByRole("link", { name: "All orders" }).click();
  await expect(page.getByRole("heading")).toHaveText("Orders");
});

test("serves a list and its detail pages at one level, a static name winning over the param", async ({ page, open, request }) => {
  await open("/convoy");
  await expect(page.getByRole("heading")).toHaveText("Convoys");

  await page.getByRole("link", { name: "Convoy 7" }).click();
  await expect(page.getByRole("heading")).toHaveText("Convoy 7");

  await page.getByRole("link", { name: "All convoys" }).click();
  await page.getByRole("link", { name: "Maker 3" }).click();
  await expect(page.getByRole("heading")).toHaveText("Maker 3");

  await open("/convoy/maker");
  await expect(page.getByRole("heading")).toHaveText("No such convoy");

  const html = { headers: { accept: "text/html" } };
  const statuses = await Promise.all(["/convoy", "/convoy/7", "/convoy/maker/3", "/convoy/maker"].map(async path => (await request.get(path, html)).status()));

  expect(statuses).toEqual([200, 200, 200, 404]);
});

test("shows a Default on every path the routes below it leave, answered with a 404", async ({ page, open, request }) => {
  for (const [path, text] of [["/docs", "Docs"], ["/docs/intro", "Intro"], ["/docs/a/b", "Docs page a/b"]]) {
    await open(path);
    await expect(page.getByRole("heading")).toHaveText(text);
  }

  expect((await request.get("/docs/a/b", { headers: { accept: "text/html" } })).status()).toBe(404);
  expect((await request.get("/docs")).status()).toBe((await request.get("/about")).status());
  expect((await request.get("/docs/data.json")).status()).toBe(404);
});

test("serves a _ module in a [name] folder at the room's path, its call and gate reading the id on this", async ({ page, request, open }) => {
  const sent: string[] = [];
  const topic = (id: string) => request.post(`/room/${id}/topic`, { data: [] });

  page.on("request", request => {
    if (request.method() == "POST") sent.push(new URL(request.url()).pathname);
  });

  await open("/room/7");
  await page.getByRole("button", { name: "Topic" }).click();
  await expect(page.locator("output")).toHaveText("Room 7 is open");
  expect(sent).toContain("/room/7/topic");
  expect(await (await topic("9")).json()).toBe("Room 9 is open");
  expect((await topic("0")).status()).toBe(403);
  expect((await request.post("/room/topic", { data: [] })).status()).not.toBe(200);
});
