import { describe, expect, it, vi } from "vitest";

import { bodyOf, capped, originOf, parsed } from "./body";
import { BadRequest, NotFound, PayloadTooLarge } from "./errors";

const post = (body: BodyInit | null, type = "application/json", headers: Record<string, string> = {}) =>
  new Request("http://localhost/", { method: "POST", body, headers: { "content-type": type, ...headers } });

describe("bodyOf", () => {
  it("will read the body once, every kind of read deriving from it", async () => {
    const origin = post('{"a":1}');
    const read = vi.spyOn(origin, "arrayBuffer");
    const request = bodyOf(origin);

    expect(bodyOf(origin)).toBe(request);
    expect(bodyOf(request)).toBe(request);
    expect(originOf(request)).toBe(origin);
    expect(originOf(origin)).toBe(origin);

    expect(await request.json()).toEqual({ a: 1 });
    expect(await request.text()).toBe('{"a":1}');
    expect(new TextDecoder().decode(await request.arrayBuffer())).toBe('{"a":1}');
    expect(await (await request.blob()).text()).toBe('{"a":1}');
    expect((await request.blob()).type).toBe("application/json");
    expect(await request.clone().text()).toBe('{"a":1}');
    expect(await new Request(request.clone()).text()).toBe('{"a":1}');
    expect(await new Response(request.body).text()).toBe('{"a":1}');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("will read form data and an empty body", async () => {
    const form = new URLSearchParams({ a: "1" });

    expect((await bodyOf(post(form, "application/x-www-form-urlencoded")).formData()).get("a")).toBe("1");
    expect(await new Response(bodyOf(post("")).body).text()).toBe("");
    expect(bodyOf(new Request("http://localhost/")).body).toBeNull();
    expect((await bodyOf(new Request("http://localhost/", { headers: {} })).blob()).type).toBe("");
  });

  it("will leave the body unread until something asks, keeping the request's other properties", () => {
    const origin = new Request("http://localhost/", { method: "PUT", body: "{}", redirect: "manual", cache: "no-store" });
    const request = bodyOf(origin);

    expect(origin.bodyUsed).toBe(false);
    expect([request.method, request.redirect, request.cache]).toEqual(["PUT", "manual", "no-store"]);
  });

  it("will read a request a host wraps in a Proxy", async () => {
    class Hosted extends Request {
      #country = "US";
      get country() { return this.#country; }
    }

    const abort = new AbortController();
    const origin = new Hosted("http://localhost/a?b=1", { method: "PUT", body: "[1]", headers: { "x-a": "1" }, redirect: "manual", signal: abort.signal });
    const wrapped = new Proxy(origin, {
      get(target, key) {
        const value = Reflect.get(target, key, target);
        return typeof value == "function" ? value.bind(target) : value;
      },
    });

    const request = bodyOf(wrapped);

    expect(wrapped.country).toBe("US");
    expect(originOf(request)).toBe(wrapped);
    expect([request.url, request.method, request.redirect, request.headers.get("x-a")]).toEqual(["http://localhost/a?b=1", "PUT", "manual", "1"]);
    expect(await request.json()).toEqual([1]);

    abort.abort();
    expect(request.signal.aborted).toBe(true);
  });
});

describe("capped", () => {
  it("will refuse a body over 1 MB by its length or its bytes", async () => {
    const big = "x".repeat((1 << 20) + 1);

    await expect(capped(post("{}", "text/plain", { "content-length": String(1 << 21) }))).rejects.toBeInstanceOf(PayloadTooLarge);
    await expect(capped(bodyOf(post(big, "text/plain")))).rejects.toThrow("The body is over 1 MB.");
    expect(await capped(bodyOf(post("hi", "text/plain")))).toBe("hi");
  });
});

describe("parsed", () => {
  const read = (body: string, type?: string, check?: (value: unknown) => unknown) => parsed(bodyOf(post(body, type)), check);

  it("will parse JSON of a json or +json type, undefined when empty", async () => {
    expect(await read('{"a":1}')).toEqual({ a: 1 });
    expect(await read("[1]", "application/ld+json; charset=utf-8")).toEqual([1]);
    expect(await read("", "text/plain")).toBeUndefined();
  });

  it("will refuse another type or invalid JSON with BadRequest", async () => {
    await expect(read("{}", "text/plain")).rejects.toThrow(new BadRequest("Expected a JSON body."));
    await expect(read("{", undefined)).rejects.toThrow(new BadRequest("The body is not valid JSON."));
    await expect(parsed(bodyOf(new Request("http://localhost/", { method: "POST", body: new Uint8Array([49]) })))).rejects.toBeInstanceOf(BadRequest);
  });

  it("will pass the value through a check, a throw refusing with BadRequest unless an HttpError", async () => {
    expect(await read('{"a":1}', undefined, value => (value as { a: number }).a + 1)).toBe(2);
    expect(await read("", undefined, value => value ?? "none")).toBe("none");

    await expect(read("{}", undefined, () => { throw new Error("a is required"); })).rejects.toThrow(new BadRequest("a is required"));
    await expect(read("{}", undefined, () => { throw "bad"; })).rejects.toThrow(new BadRequest("bad"));
    await expect(read("{}", undefined, () => { throw new NotFound("no"); })).rejects.toBeInstanceOf(NotFound);
  });
});
