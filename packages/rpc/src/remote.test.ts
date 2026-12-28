import { AsyncLocalStorage } from "node:async_hooks";

import { describe, expect, it, vi } from "vitest";

import { Current, install, within } from "./context";
import { addressesOf, serverFor as served } from "./remote";

const serverFor = (classes: Record<string, Record<string, unknown>>, gates: Record<string, string[]> = {}) =>
  served(classes, { ...Object.fromEntries(Object.keys(classes).map(address => [address, []])), ...gates });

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

    expect(server.mock.calls).toEqual([[{ address: "/note", name: "Note", gates: [] }]]);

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

  it("will give a class the gates it is behind, asking again only when they change", () => {
    const Gated = { server: vi.fn(({ gates }: { gates: string[] }) => () => gates) };
    const ask = (...gates: string[]) => serverFor({ "/a/gated": { Gated } }, { "/a/gated": gates })["/a/gated"](0);

    expect([ask("/"), ask("/")]).toEqual([["/"], ["/"]]);
    expect(Gated.server).toHaveBeenCalledTimes(1);

    expect(ask("/", "/a")).toEqual(["/", "/a"]);
    expect(ask("/,/a")).toEqual(["/,/a"]);
    expect(Gated.server).toHaveBeenCalledTimes(3);
  });

  it("will shut out a class no longer served at an address, or replaced there, until it is served again", () => {
    const made = () => ({ server: vi.fn(({ gates }: { gates: string[] }) => () => gates) });
    const [A, B, B2] = [made(), made(), made()];
    const last = new Map();
    const pass = (classes: Record<string, Record<string, unknown>>) => served(classes, { "/a": [], "/b": ["/"] }, last);
    const behind = ({ server }: typeof A) => server.mock.calls.map(([{ gates }]) => gates);

    pass({ "/a": { A }, "/b": { B } });
    pass({ "/a": { A }, "/b": { B } });
    expect([behind(A), behind(B)]).toEqual([[[]], [["/"]]]);

    pass({ "/a": { A } });
    pass({ "/a": { A } });
    expect([behind(A), behind(B)]).toEqual([[[]], [["/"], [""]]]);

    pass({ "/a": { A }, "/b": { B } });
    pass({ "/a": { A }, "/b": { B2 } });
    expect([behind(A), behind(B), behind(B2)]).toEqual([[[]], [["/"], [""], ["/"], [""]], [["/"]]]);
  });

  it("will not shut out a class still served at another address, nor one gone twice", () => {
    const Both = { server: vi.fn((_: { gates: string[] }) => () => 1) };
    const last = new Map();
    const lists = { "/a": [], "/b": [] };

    served({ "/a": { Both }, "/b": { Both } }, lists, last);
    served({ "/a": { Both } }, lists, last);
    expect(Both.server).toHaveBeenCalledTimes(2);

    served({}, {}, last);
    expect(Both.server.mock.calls.slice(2).map(([{ gates }]) => gates)).toEqual([[""]]);
    expect(last.size).toBe(0);
  });

  it("will serve the rest where a class no longer served can't be set up again", () => {
    const Fails = { server: vi.fn(() => () => 1).mockImplementationOnce(() => () => 1).mockImplementation(() => { throw new Error("No."); }) };
    const last = new Map();

    served({ "/f": { Fails } }, { "/f": [] }, last);
    expect(served({}, {}, last)).toEqual({});
    expect(Fails.server).toHaveBeenCalledTimes(2);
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

  it("will leave out an address no longer served", () => {
    class Old {
      static server = Note.server;
    }

    const last = new Map();

    served({ "/old": { Old } }, { "/old": [] }, last);
    expect(addressesOf(new Old())).toEqual(["/old"]);

    served({}, {}, last);
    expect(addressesOf(new Old())).toBeUndefined();
  });
});
