import { AsyncLocalStorage } from "node:async_hooks";

import { describe, expect, it, vi } from "vitest";

import { Current, install, within } from "./context";
import { addressesOf, serverFor } from "./remote";

describe("serverFor", () => {
  class Base {
    static server({ address, name }: { address: string; name: string }) {
      return (body: unknown) => [this.name, address, name, body];
    }
  }

  class Note extends Base {}
  class Lost extends Error {}

  it("will answer for a class with what its static server returns, given its address and name", () => {
    const served = serverFor({ "/admin/notes/memo": { Memo: Note }, "/note": { Note } });

    expect(Object.keys(served)).toEqual(["/admin/notes/memo", "/note"]);
    expect(served["/admin/notes/memo"]("hi")).toEqual(["Note", "/admin/notes/memo", "Memo", "hi"]);
    expect(served["/note"]("hi")).toEqual(["Note", "/note", "Note", "hi"]);
  });

  it("will call a class's static server once, before any request", () => {
    const answer = vi.fn();
    const server = vi.fn(() => answer);
    const served = serverFor({ "/note": { Note: { server } } });

    expect(server.mock.calls).toEqual([[{ address: "/note", name: "Note" }]]);

    served["/note"](1);
    served["/note"](2);

    expect(server).toHaveBeenCalledTimes(1);
    expect(answer.mock.calls).toEqual([[1], [2]]);
  });

  it("will keep an address's function from one asking to the next, until the static changes", () => {
    const Kept = { server: vi.fn((): (() => string) => () => "old") };
    const ask = () => serverFor({ "/kept": { Kept } })["/kept"](0);

    expect([ask(), ask()]).toEqual(["old", "old"]);
    expect(Kept.server).toHaveBeenCalledTimes(1);

    Kept.server = vi.fn((): (() => string) => () => "new");
    expect([ask(), ask()]).toEqual(["new", "new"]);
    expect(Kept.server).toHaveBeenCalledTimes(1);
  });

  it("will call a static server in no request, and the function it returns in the one asking", async () => {
    install();

    const read = () => {
      try {
        return Current.get().url.pathname;
      } catch {
        return "none";
      }
    };
    const callers = new AsyncLocalStorage<string>();
    const Eager = {
      server() {
        const first = [read(), callers.getStore()];
        return () => [...first, read(), callers.getStore()];
      },
    };
    const ask = (path: string, caller: string) => callers.run(caller, () => within(new Request(`http://localhost${path}`), [], () => serverFor({ "/eager": { Eager } })["/eager"](0)));

    expect([await ask("/a", "ann"), await ask("/b", "bob")]).toEqual([["none", undefined, "/a", "ann"], ["none", undefined, "/b", "bob"]]);
  });

  it("will throw naming a class whose static server throws or is async, leaving no rejection behind", async () => {
    const lost = vi.fn();
    const fail = new Error("No table.");

    process.on("unhandledRejection", lost);

    expect(() => serverFor({ "/a/bad": { Bad: { server: () => { throw fail; } } } })).toThrow(expect.objectContaining({ message: "/a/bad: Bad's static server() threw - No table.", cause: fail }));
    expect(() => serverFor({ "/a/odd": { Odd: { server: () => { throw "odd"; } } } })).toThrow("/a/odd: Odd's static server() threw - odd");
    expect(() => serverFor({ "/a/late": { Late: { server: async () => { throw fail; } } } })).toThrow("/a/late: Late's static server() is async - return the function itself, and await inside it.");

    await new Promise(done => setTimeout(done, 10));
    process.off("unhandledRejection", lost);
    expect(lost).not.toHaveBeenCalled();
  });

  it("will throw if a class has no static server, or one returning no function", () => {
    expect(() => serverFor({ "/a/note": { Note }, "/a/lost": { Lost } })).toThrow("/a/lost: Lost has no static server()");
    expect(() => serverFor({ "/a/gone": { Gone: undefined } })).toThrow("/a/gone: Gone has no static server()");
    expect(() => serverFor({ "/a/bare": { Bare: { server: () => ({}) } } })).toThrow("/a/bare: Bare's static server() must return the function answering its requests.");
  });
});

describe("addressesOf", () => {
  class Note {
    static server() {
      return () => {};
    }
  }

  class Memo extends Note {}

  it("will give where a class is served, and nothing for a subclass that is not", () => {
    expect(addressesOf(new Note())).toBeUndefined();

    serverFor({ "/a/note": { Note }, "/b/note": { Note } });
    expect(addressesOf(new Note())).toEqual(["/a/note", "/b/note"]);
    expect(addressesOf(new Memo())).toBeUndefined();

    for (const other of [{ constructor: Note }, Object.assign(Object.create(null), { constructor: Note }), Object.create(new Note())])
      expect(addressesOf(other)).toBeUndefined();

    serverFor({ "/memo": { Memo } });
    expect(addressesOf(new Memo())).toEqual(["/memo"]);
    expect(addressesOf({})).toBeUndefined();
  });

  it("will give nothing for a class whose static server failed", () => {
    class Bad {
      static server() {
        throw new Error("No table.");
      }
    }

    expect(() => serverFor({ "/bad": { Bad } })).toThrow("No table.");
    expect(addressesOf(new Bad())).toBeUndefined();
  });
});
