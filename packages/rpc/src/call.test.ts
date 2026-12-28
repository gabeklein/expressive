import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Model } from "@expressive/mvc";

import { argsOf, refusal, verify, type Endpoint, type Seats } from "./call";
import { parse } from "./codec";
import { Current, install } from "./context";
import { NotFound } from "./errors";
import { dispatch } from "./http/call";
import { serverFor } from "./remote";

const signed = (calls: Record<string, unknown>) => Object.fromEntries(Object.keys(calls).map(name => [name, []]));

async function call(endpoints: Endpoint[], path: string, name: string, { args = [], dev = false, seats }: { args?: unknown[]; dev?: boolean; seats?: Seats } = {}) {
  const request = new Request(`http://localhost${path.replace(/\/$/, "")}/${name}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(args) });
  const response = await dispatch(request, () => endpoints, dev, seats);
  const text = await response.text();

  return { status: response.status, body: text ? (parse(text) as any) : undefined };
}

beforeAll(() => install());

let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  error.mockRestore();
});

describe("call endpoints", () => {
  const at = (...pattern: string[]): Endpoint => ({ pattern, signatures: { which: [] }, exports: async () => ({ calls: { which: async () => [pattern, Current.get().params] }, classes: {} }) });
  const endpoints = [at("blog", ":slug"), at("blog", "new"), at("docs", "*"), at()];
  const which = async (list: Endpoint[], path: string) => {
    const { status, body } = await call(list, path, "which");
    return status === 200 ? body[0] : undefined;
  };

  it("will match a path to the most specific endpoint", async () => {
    expect(await which(endpoints, "/blog/new")).toEqual(["blog", "new"]);
    expect(await which(endpoints, "/blog/hello")).toEqual(["blog", ":slug"]);
    expect(await which(endpoints, "/docs/a/b")).toEqual(["docs", "*"]);
    expect(await which(endpoints, "/")).toEqual([]);
  });

  it("will bind a path's segments to the endpoint's pattern", async () => {
    expect((await call(endpoints, "/blog/hello", "which")).body[1]).toEqual({ slug: "hello" });
    expect((await call(endpoints, "/docs/a/b", "which")).body[1]).toEqual({ "*": "a/b" });
  });

  it("will prefer a param to a catch-all", async () => {
    expect(await which([at("docs", "*"), at("docs", ":page")], "/docs/a")).toEqual(["docs", ":page"]);
  });

  it("will prefer a folder to its catch-all sibling for the folder's own path", async () => {
    expect(await which([at("blog", "*"), at("blog")], "/blog")).toEqual(["blog"]);
    expect(await which([at("*"), at()], "/")).toEqual([]);
    expect(await which([at("*"), at()], "/a")).toEqual(["*"]);
  });

  it("will not match a path no endpoint owns", async () => {
    expect((await call(endpoints, "/blog", "which")).status).toBe(404);
    expect((await call(endpoints, "/blog/a/b", "which")).status).toBe(404);
  });
});

describe("argsOf", () => {
  const body = (text?: string) => new Request("http://localhost/", { method: "POST", body: text });

  it("will take no body as no arguments", async () => {
    expect(await argsOf(body(), ["a"])).toEqual([]);
  });

  it("will take an array by position, whatever the signature", async () => {
    expect(await argsOf(body('[1, {"$date": "2026-01-01T00:00:00.000Z"}]'))).toEqual([1, new Date("2026-01-01")]);
    expect(await argsOf(body("[1]"), ["a", "b"])).toEqual([1]);
  });

  it("will key an object by parameter name, a rest parameter's as an array", async () => {
    expect(await argsOf(body('{"b": 2, "a": 1}'), ["a", "b"])).toEqual([1, 2]);
    expect(await argsOf(body('{"b": 2}'), ["a", "b"])).toEqual([undefined, 2]);
    expect(await argsOf(body('{"a": 1, "rest": [2, 3]}'), ["a", "...rest"])).toEqual([1, 2, 3]);
    expect(await argsOf(body('{"a": 1}'), ["a", "...rest"])).toEqual([1]);
    expect(await argsOf(body('{"labels": ["x"]}'), ["labels"])).toEqual([["x"]]);
    expect(await argsOf(body('{"page": 2}'), ["id", "page="])).toEqual([undefined, 2]);
  });

  it("will take an object as the one destructured argument", async () => {
    expect(await argsOf(body('{"title": "x"}'), null)).toEqual([{ title: "x" }]);
    expect(await argsOf(body('{"title": "x"}'), "=")).toEqual([{ title: "x" }]);
    await expect(argsOf(body("1"), "=")).rejects.toThrow("Expected a JSON object of arguments, by parameter name.");
  });

  it("will throw BadRequest for a body it cannot read", async () => {
    await expect(argsOf(body("{"), [])).rejects.toThrow("The body is not valid JSON.");
    await expect(argsOf(body('{"a": 1}'))).rejects.toThrow("Send the arguments as a JSON array - this server knows them by position only.");
    await expect(argsOf(body("1"), ["a"])).rejects.toThrow("Expected a JSON object of arguments, by parameter name.");
    await expect(argsOf(body("null"), ["a"])).rejects.toThrow("Expected a JSON object");
    await expect(argsOf(body('{"c": 1}'), ["a", "...b", "d="])).rejects.toThrow("c is not a parameter - expected a, b, d.");
    await expect(argsOf(body('{"c": 1}'), [])).rejects.toThrow("c is not a parameter - expected none.");
    await expect(argsOf(body('{"b": 1}'), ["...b"])).rejects.toThrow("b is a rest parameter - send an array.");
    await expect(argsOf(body('{"__proto__": {"admin": true}}'), ["a"])).rejects.toThrow("__proto__ is not a parameter - expected a.");
  });

  it("will read only a body's own keys, never inherited ones", async () => {
    expect(await argsOf(body("{}"), ["constructor", "...toString"])).toEqual([undefined]);
  });
});

describe("refusal", () => {
  const request = (method: string, headers: Record<string, string> = {}) => new Request("http://localhost/", { method, headers });

  it("will pass a JSON POST from the same site, or with no Sec-Fetch-Site", () => {
    expect(refusal(request("POST", { "content-type": "application/json; charset=utf-8" }))).toBeUndefined();
    expect(refusal(request("POST", { "content-type": "application/json", "sec-fetch-site": "same-site" }))).toBeUndefined();
  });

  it("will refuse another method, another content-type, and a cross-site request", () => {
    expect(refusal(request("GET"))).toMatchObject({ name: "MethodNotAllowed", status: 405 });
    expect(refusal(request("POST"))).toMatchObject({ status: 415, message: "A call's content-type is application/json." });
    expect(refusal(request("POST", { "content-type": "text/plain" }))).toMatchObject({ status: 415 });
    expect(refusal(request("POST", { "content-type": "application/json", "sec-fetch-site": "cross-site" }))).toMatchObject({ name: "Forbidden", status: 403 });
  });
});

describe("verify", () => {
  it("will throw if an exported class is not an Error subclass", () => {
    expect(() => verify("/tally", { calls: {}, classes: { Ok: class extends Error {} } })).not.toThrow();
    expect(() => verify("/tally", { calls: {}, classes: { Bad: class {} } })).toThrow("/tally exports Bad, which is neither an async function nor an Error subclass.");
    expect(() => verify("/tally", { calls: {}, classes: { Odd: 1 } })).toThrow("exports Odd");
  });
});

describe("a call", () => {
  class Limit extends Error {
    status = 409;
    constructor(public limit: number) { super(`Over ${limit}`); }
  }
  class Odd extends Error { status = "odd"; }
  class Tally extends Model { total = 7; }

  const calls: Record<string, unknown> = {
    add: async (a: number, b: number) => a + b,
    path: async () => Current.get().url.pathname,
    total: async () => Tally.get().total,
    limit: async () => { throw new Limit(3); },
    odd: async () => { throw new Odd("Odd"); },
    missing: async () => { throw new NotFound("Gone"); },
    fail: async () => { throw new Error("Nope"); },
    raw: async () => { throw "raw"; },
  };
  const endpoints: Endpoint[] = [
    { pattern: ["tally", ":id"], signatures: signed(calls), exports: async () => ({ calls, classes: { "/tally#Limit": Limit, "/tally#Odd": Odd, "/tally#NotFound": NotFound } }) },
  ];
  const run = (name: string, options?: Parameters<typeof call>[3]) => call(endpoints, "/tally/a", name, options);

  it("will run a call in its folder and reply its value", async () => {
    expect(await run("add", { args: [1, 2] })).toEqual({ status: 200, body: 3 });
    expect(await run("path")).toEqual({ status: 200, body: "/tally/a/path" });
  });

  it("will seat the folders along the call's path", async () => {
    const seats = async (pattern: string[]) => (pattern.length === 2 ? Tally : undefined);

    expect((await run("total", { seats })).body).toBe(7);
  });

  it("will reply an exported error's id, fields and numeric status", async () => {
    expect(await run("limit")).toEqual({ status: 409, body: { type: "/tally#Limit", detail: "Over 3", status: 409, limit: 3 } });
    expect(await run("odd")).toEqual({ status: 500, body: { type: "/tally#Odd", detail: "Odd", status: "odd" } });
  });

  it("will prefer a known id to an exported one", async () => {
    expect((await run("missing")).body.type).toBe("http:NotFound");
  });

  it("will hide any other error's message outside development, logging it in both", async () => {
    await run("limit");
    await run("missing");
    expect(error).not.toHaveBeenCalled();

    expect((await run("fail")).body).toEqual({ status: 500, detail: "Internal error." });
    expect((await run("raw", { dev: true })).body).toEqual({ status: 500, detail: "Internal error." });
    expect((await run("fail", { dev: true })).body).toMatchObject({ detail: "Nope", stack: expect.stringContaining("Error: Nope") });
    expect(error.mock.calls).toEqual([[new Error("Nope")], ["raw"], [new Error("Nope")]]);
  });
});

describe("unknown error classes", () => {
  it("will warn once per class, in development, of an error class it does not know", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    class Unlisted extends Error {}
    const calls = {
      odd: async () => { throw new Unlisted("Odd"); },
      bug: async () => { throw new TypeError("Bug"); },
    };
    const endpoints: Endpoint[] = [{ pattern: [], signatures: signed(calls), exports: async () => ({ calls, classes: {} }) }];

    try {
      expect((await call(endpoints, "/", "odd", { dev: true })).body).toMatchObject({ detail: "Odd" });
      await call(endpoints, "/", "odd", { dev: true });
      await call(endpoints, "/", "bug", { dev: true });
      await call(endpoints, "/", "odd");

      expect(warn.mock.calls).toEqual([[`Unlisted is not a known error class, so a build replies "Internal error." for it - export it from a module the client calls, or list it in errors.`]]);
      expect(error).toHaveBeenCalledTimes(4);
    } finally {
      warn.mockRestore();
    }
  });
});

describe("error ids", () => {
  it("will find the nearest exported or known class of an error", async () => {
    class Base extends Error {}
    class Leaf extends Base {}
    class Lost extends NotFound {}
    const calls = {
      leaf: async () => { throw new Leaf(); },
      lost: async () => { throw new Lost("Lost"); },
      plain: async () => { throw new Error(); },
    };
    const endpoints: Endpoint[] = [{ pattern: [], signatures: signed(calls), exports: async () => ({ calls, classes: { "#Base": Base } }) }];

    expect((await call(endpoints, "/", "leaf")).body.type).toBe("#Base");
    expect((await call(endpoints, "/", "lost")).body.type).toBe("http:NotFound");
    expect((await call(endpoints, "/", "plain")).body.type).toBeUndefined();
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("will name an error past an endpoint that fails to load", async () => {
    class Shut extends Error {}
    const calls = { shut: async () => { throw new Shut("Shut."); } };
    const broken: Endpoint = { pattern: ["billing"], signatures: { pay: [] }, exports: async () => { throw new Error("BILLING_KEY is not set."); } };
    const endpoints: Endpoint[] = [broken, { pattern: [], signatures: signed(calls), exports: async () => ({ calls, classes: { "#Shut": Shut } }) }];

    expect(await call(endpoints, "/", "shut")).toEqual({ status: 500, body: { type: "#Shut", detail: "Shut." } });
  });
});

describe("an instance of a class served", () => {
  const setup = () => {
    class Note {
      static server() {
        return () => {};
      }

      toJSON() {
        return { id: 1 };
      }
    }

    const loaded = vi.fn(async () => {
      serverFor({ "/notes/note": { Note } }, { "/notes/note": [] });

      return { calls: {}, classes: {} };
    });

    const broken = vi.fn(async (): Promise<never> => {
      throw new Error("Broken module.");
    });

    const run = async (value: unknown) => {
      const first: Endpoint = { pattern: ["first"], signatures: { get: [] }, exports: async () => ({ calls: { get: () => value }, classes: {} }) };
      const endpoints = [first, { pattern: ["notes"], signatures: {}, exports: loaded }, { pattern: ["broken"], signatures: {}, exports: broken }];
      const request = new Request("http://localhost/first/get", { method: "POST", headers: { "content-type": "application/json" }, body: "[]" });

      return (await dispatch(request, () => endpoints, false)).text();
    };

    return { Note, loaded, run };
  };

  it("will be sent with its address, its module loaded to learn it", async () => {
    const { Note, loaded, run } = setup();

    expect(JSON.parse(await run([new Note()]))).toEqual([{ $class: [{ id: 1 }, "/notes/note"] }]);
    expect(JSON.parse(await run(new Note()))).toEqual({ $class: [{ id: 1 }, "/notes/note"] });
    expect(loaded).toHaveBeenCalledTimes(1);
  });

  it("will look once for a class not served, and not for a plain value", async () => {
    const { loaded, run } = setup();

    class Other {
      toJSON() {
        return "other";
      }
    }

    expect(await run({ a: 1, at: new Date(0) })).toContain("$date");
    expect(loaded).not.toHaveBeenCalled();

    expect(await Promise.all([run(new Other()), run(new Other())])).toEqual([`"other"`, `"other"`]);
    expect(await run([new Other(), { toJSON: () => 1, constructor: undefined }])).toBe(`["other",1]`);
    expect(loaded).toHaveBeenCalledTimes(1);
  });

  it("will not be taken from a client", async () => {
    const { run } = setup();
    const take: Endpoint = { pattern: ["take"], signatures: { it: ["value"] }, exports: async () => ({ calls: { it: vi.fn() }, classes: {} }) };

    await run(1);
    expect(await call([take], "/take", "it", { args: [{ $class: [{ id: 1 }, "/notes/note"] }] })).toMatchObject({ status: 400 });
  });
});
