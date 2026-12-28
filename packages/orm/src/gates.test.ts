import { expect, it } from "vitest";
import { clears, guard } from "./gates";

it("will clear a class behind only gates the request passed", () => {
  class Post {}
  class Staff {}

  guard(Post, "/api/post", ["/api"]);
  guard(Staff, "/api/admin/staff", ["/api", "/api/admin"]);

  expect(clears(["/api", "/api/admin"], Post)).toBe(true);
  expect(clears(["/api", "/api/admin"], Staff)).toBe(true);
  expect(clears(["/api"], Staff)).toBe(false);
  expect(clears([], Post)).toBe(false);
})

it("will not clear a class never served, nor by a subclass of it", () => {
  class Base {}
  class Post extends Base {}

  guard(Post, "/post", []);

  expect(clears([], Post)).toBe(true);
  expect(clears(["/api"], Base)).toBe(false);
})

it("will hold a class served twice to the gates of both, and to the last given for an address", () => {
  class Post {}

  guard(Post, "/post", ["/"]);
  guard(Post, "/admin/post", ["/", "/admin"]);

  expect(clears(["/"], Post)).toBe(false);

  guard(Post, "/admin/post", ["/"]);

  expect(clears(["/"], Post)).toBe(true);
})
