import { expect, test } from "@playwright/test";

const headers = { authorization: "Bearer example" };

test("serves api/ routes, each folder behind its gate", async ({ request }) => {
  expect(await (await request.get("/api/health")).json()).toEqual({ ok: true });
  expect((await request.get("/api/notes/all")).status()).toBe(401);
  expect(await (await request.post("/api/notes/all", { headers, data: { text: "Feed the cat" } })).json()).toEqual({ count: 2 });
  expect(await (await request.get("/api/notes/all", { headers })).json()).toEqual(["Water the plants", "Feed the cat"]);
});

test("answers no address as a page", async ({ request }) => {
  expect((await request.get("/", { headers: { accept: "text/html" } })).status()).toBe(404);
});
