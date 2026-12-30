import { describe, expect, it } from "vitest";

import { check } from "./check";

describe("check", () => {
  it("will return settings it reads", () => {
    const settings = { target: "fetch", port: 1, handle() {} };

    expect(check(settings, ["default", "Room"])).toBe(settings);
  });

  it("will name where a 0.6 key went", () => {
    expect(() => check({ fetch() {} })).toThrow("index.ts: `fetch` and `around` became `handle`. See ");
    expect(() => check({ around() {} })).toThrow("`fetch` and `around` became `handle`.");
    expect(() => check({ scheduled() {} })).toThrow("`scheduled` goes in server.ts, beside the app it exports.");
    expect(() => check({ ports: 1 })).toThrow("`ports` is not a setting.");
    expect(() => check({ env: () => ({}) })).toThrow("`env` is set in index.dev.ts, never index.ts.");
    expect(() => check({ remote: { opaque: false } })).toThrow("`remote` is gone - a call is named by its path on every build.");
  });

  it("will throw for a bindings export, pointing at index.dev.ts", () => {
    expect(() => check({}, ["default", "bindings"])).toThrow("`bindings` became `settings.env`, set in index.dev.ts.");
    expect(() => check({}, ["default", "bindings"], "index.dev.ts")).toThrow("index.dev.ts: `bindings` became `settings.env`");
  });

  it("will read env from index.dev.ts only", () => {
    const settings = { port: 1, env: () => ({}) };

    expect(check(settings, ["default"], "index.dev.ts")).toBe(settings);
    expect(check({ env: undefined }, [], "index.dev.ts")).toEqual({ env: undefined });
    expect(() => check({ around() {} }, [], "index.dev.ts")).toThrow("index.dev.ts: `fetch` and `around` became `handle`.");
    expect(() => check({ env: {} }, [], "index.dev.ts")).toThrow("index.dev.ts: `env` is a function returning the bindings");
    expect(() => check(undefined, [], "index.dev.ts")).toThrow("index.dev.ts: no default export");
  });

  it("will throw for host, pointing at server.ts", () => {
    expect(() => check({ target: "fetch", host: () => ({}) })).toThrow("index.ts: `host` became server.ts beside index.ts");
    expect(() => check({ host: () => ({}) })).toThrow("packages/web#server-entry");
  });

  it("will link a 0.6 key to the upgrade notes, any other to where it is documented", () => {
    const link = (settings: unknown, ...rest: [string[]?, "index.dev.ts"?]) => {
      try {
        check(settings, ...rest);
      } catch (error) {
        return (error as Error).message.split("#")[1];
      }
    };

    for (const key of ["fetch", "around", "remote"]) expect(link({ [key]: {} })).toBe("from-06");
    expect(link({}, ["bindings"])).toBe("from-06");

    expect(link({ prot: 1 })).toBe("server");
    expect(link(null)).toBe("server");
    expect(link({ scheduled() {} })).toBe("server-entry");
    expect(link({ env() {} })).toBe("env-and-indexdevts");
    expect(link({ env: {} }, [], "index.dev.ts")).toBe("env-and-indexdevts");
    expect(link(undefined, [], "index.dev.ts")).toBe("env-and-indexdevts");
  });

  it("will throw for a default export that is not settings", () => {
    expect(() => check(null)).toThrow("the default export is not config({ ... }).");
  });
});
