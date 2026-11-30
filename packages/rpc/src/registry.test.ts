import { describe, expect, it } from "vitest";

import { registry } from "./registry";

describe("registry", () => {
  it("will define a named Error class for an id, and rebuild a problem as it", () => {
    const { define, rebuild } = registry();
    const Limit = define("/tally#Limit", "Limit");
    const error = rebuild({ type: "/tally#Limit", detail: "Over 3", stack: "hidden", limit: 3 });

    expect(Limit.name).toBe("Limit");
    expect(error).toBeInstanceOf(Limit);
    expect(error).toMatchObject({ name: "Limit", message: "Over 3", limit: 3 });
    expect(error).not.toHaveProperty("stack", "hidden");
  });

  it("will keep a __proto__ field as an own property, never the prototype", () => {
    const fields = JSON.parse('{"detail": "a", "__proto__": {"admin": true}}');
    const error = registry().rebuild(fields) as Error & { admin?: boolean };

    expect(Object.getPrototypeOf(error)).toBe(Error.prototype);
    expect([error.admin, Object.hasOwn(error, "__proto__")]).toEqual([undefined, true]);
  });

  it("will rebuild a known id as its class, and anything else as Error", () => {
    class Known extends Error {}
    const { rebuild } = registry({ "fixed:Known": Known });

    expect(rebuild({ type: "fixed:Known", detail: "a" })).toBeInstanceOf(Known);
    expect(rebuild({ type: "/other#Nope", detail: "b" }).constructor).toBe(Error);
    expect(rebuild({ detail: "c" }).constructor).toBe(Error);
  });

  it("will define a class under the parent its id names", () => {
    class Known extends Error {}
    const { define, rebuild } = registry({ "fixed:Known": Known });
    const Limit = define("/tally#Limit", "Limit", "fixed:Known");
    const Over = define("/tally#Over", "Over", "/tally#Limit");
    const error = rebuild({ type: "/tally#Over", detail: "Over 3" });

    expect(Limit.prototype).toBeInstanceOf(Known);
    expect(error).toBeInstanceOf(Over);
    expect(error).toBeInstanceOf(Limit);
    expect(error).toBeInstanceOf(Known);
    expect(error).toMatchObject({ name: "Over", message: "Over 3" });
  });

  it("will define a class under Error when its parent is unknown", () => {
    const { define } = registry();

    expect(Object.getPrototypeOf(define("/tally#Limit", "Limit", "/elsewhere#Base"))).toBe(Error);
  });

  it("will define an id given a class as that class, whether known at first or added", () => {
    class Known extends Error {}
    class Later extends Error {}
    const { add, define, rebuild } = registry({ Known });

    add({ Later });

    expect(define("Known", "Known")).toBe(Known);
    expect(define("Later", "Later")).toBe(Later);
    expect(rebuild({ type: "Later", detail: "a" })).toBeInstanceOf(Later);
  });
});
