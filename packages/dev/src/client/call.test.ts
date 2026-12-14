import { describe, expect, it } from "vitest";

import { calledAt } from "./call";

describe("calledAt", () => {
  it("will leave a path without params as written", () => {
    expect(calledAt("/admin", "save", "/anywhere")).toBe("/admin");
  });

  it("will fill each param from the page's path, its literals in any case, a named module's name kept", () => {
    expect(calledAt("/order/:id", "total", "/Order/7")).toBe("/order/7");
    expect(calledAt("/base/order/:id/line/:n/notes", "log", "/base/order/a%20b/line/2")).toBe("/base/order/a%20b/line/2/notes");
  });

  it("will throw naming what a page outside the params lacks", () => {
    expect(() => calledAt("/order/:id", "total", "/order")).toThrow("total() is served at /order/:id/total, and /order has no id to fill it from - call it from a page under /order/:id.");
    expect(() => calledAt("/order/:id/notes", "log", "/")).toThrow("log() is served at /order/:id/notes/log, and / has no /order to fill it from - call it from a page under /order/:id.");
  });
});
