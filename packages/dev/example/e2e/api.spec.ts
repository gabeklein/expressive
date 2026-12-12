import { expect, test } from "./fixture";

test("answers an api/ route's verbs, reading the body and params", async ({ request }) => {
  const hello = await request.get("/api/hello");
  const head = await request.head("/api/hello");
  const echo = await request.post("/api/echo", { data: { a: 1 } });

  expect(await hello.json()).toEqual({ hello: "world" });
  expect([head.status(), await head.text()]).toEqual([200, ""]);
  expect(await echo.json()).toEqual({ echo: { a: 1 } });
  expect(await (await request.get("/api/photo/a%20b")).json()).toEqual({ photo: "a b" });
});

test("refuses a method a route does not export with 405 and Allow", async ({ request }) => {
  const reply = await request.delete("/api/hello");

  expect([reply.status(), reply.headers()["allow"]]).toEqual([405, "GET, HEAD"]);
});

test("hands a catch-all's paths to the fetch handler it returns", async ({ request }) => {
  const reply = await request.put("/api/legacy/users/1");

  expect(await reply.json()).toEqual({ legacy: "/api/legacy/users/1", method: "PUT" });
});

test("gates a folder by its index default, on paths it serves and ones it doesn't", async ({ request }) => {
  const refused = await request.get("/api/admin/me");
  const unmatched = await request.get("/api/admin/nope");
  const admin = { headers: { cookie: "admin=root" } };

  expect([refused.status(), await refused.json()]).toEqual([403, { message: "Admins only." }]);
  expect(unmatched.status()).toBe(403);
  expect(await (await request.get("/api/admin/me", admin)).json()).toEqual({ admin: "root" });
  expect((await request.get("/api/admin/nope", admin)).status()).toBe(404);
});

test("answers an unmatched /api path with a JSON 404, never the shell", async ({ request }) => {
  const reply = await request.get("/api/nope", { headers: { accept: "text/html" } });

  expect([reply.status(), reply.headers()["content-type"]]).toEqual([404, "application/json"]);
  expect(await reply.json()).toEqual({ message: "No route in api/ serves /api/nope - paths under /api belong to api/." });
});

test("serves a module of calls only at its calls, and the route on its path apart", async ({ request }) => {
  const calls = await request.get("/api/admin/desk", { headers: { cookie: "admin=root" } });
  const note = await request.get("/api/note");

  expect(await calls.json()).toEqual({ desk: "root" });
  expect([note.status(), (await note.json()).message]).toEqual([404, "No route in api/ serves /api/note - paths under /api belong to api/."]);
});

test("serves no route for a plain helper beside the routes", async ({ request }) => {
  const reply = await request.get("/api/greeting");

  expect([reply.status(), (await reply.json()).message]).toEqual([404, "No route in api/ serves /api/greeting - paths under /api belong to api/."]);
});

test("calls an api/ module's functions from the app, under its folder's gate, keeping their error classes", async ({ page, context, baseURL, open }) => {
  await open("/staff");
  const output = page.locator("output");

  await page.getByRole("button", { name: "Who" }).click();
  await expect(output).toHaveText("Forbidden: Admins only.");

  await context.addCookies([{ name: "admin", value: "root", url: baseURL! }]);
  await page.getByRole("button", { name: "Who" }).click();
  await expect(output).toHaveText("root");

  await page.getByRole("button", { name: "Lock" }).click();
  await expect(output).toHaveText("Locked until noon");
});

test("answers a folder's verbs at its URL, and the calls of the file beside it below", async ({ request, open }) => {
  await open("/staff");

  const admin = { headers: { cookie: "admin=root" } };
  const post = await request.post("/api/admin/desk", { ...admin, data: [] });
  const call = await request.post("/api/admin/desk/whoami", { ...admin, headers: { ...admin.headers, "content-type": "application/json" } });
  const get = await request.get("/api/admin/desk/whoami", admin);

  expect(await (await request.get("/api/admin/desk", admin)).json()).toEqual({ desk: "root" });
  expect([post.status(), post.headers()["allow"]]).toEqual([405, "GET, HEAD"]);
  expect([call.status(), call.headers()["content-type"], await call.json()]).toEqual([200, "application/json", "root"]);
  expect([get.status(), get.headers()["allow"]]).toEqual([405, "POST"]);
});

test("refuses a call that is not JSON, or comes from another site", async ({ request, open }) => {
  await open("/staff");

  const admin = { cookie: "admin=root" };
  const text = await request.post("/api/admin/desk/whoami", { headers: { ...admin, "content-type": "text/plain" }, data: "" });
  const cross = await request.post("/api/admin/desk/whoami", { headers: { ...admin, "content-type": "application/json", "sec-fetch-site": "cross-site" } });

  expect([text.status(), text.headers()["content-type"]]).toEqual([415, "application/problem+json"]);
  expect([cross.status(), (await cross.json()).detail]).toEqual([403, "A call from another site is refused."]);
});
