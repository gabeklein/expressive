import { describe, expect, it, vi } from "vitest";

import { Current, install, within } from "./context";
import { serverOf } from "./remote";

describe("serverOf", () => {
  class Base {
    static server({ address, name }: { address: string; name: string }) {
      return (body: unknown) => [this.name, address, name, body];
    }
  }

  class Note extends Base {}
  class Lost extends Error {}

  it("will answer for a class with what its static server returns, given its address and name", () => {
    const served = serverOf({ "/admin/notes/Memo": Note, "/Note": Note });

    expect(Object.keys(served)).toEqual(["/admin/notes/Memo", "/Note"]);
    expect(served["/admin/notes/Memo"]("hi")).toEqual(["Note", "/admin/notes/Memo", "Memo", "hi"]);
    expect(served["/Note"]("hi")).toEqual(["Note", "/Note", "Note", "hi"]);
  });

  it("will call a class's static server once, before any request", () => {
    const answer = vi.fn();
    const server = vi.fn(() => answer);
    const served = serverOf({ "/Note": { server } });

    expect(server.mock.calls).toEqual([[{ address: "/Note", name: "Note" }]]);

    served["/Note"](1);
    served["/Note"](2);

    expect(server).toHaveBeenCalledTimes(1);
    expect(answer.mock.calls).toEqual([[1], [2]]);
  });

  it("will keep an address's function from one asking to the next, until the static changes", () => {
    const Kept = { server: vi.fn((): (() => string) => () => "old") };
    const ask = () => serverOf({ "/Kept": Kept })["/Kept"](0);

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
    const Eager = {
      server() {
        const first = read();
        return () => [first, read()];
      },
    };
    const ask = (path: string) => within(new Request(`http://localhost${path}`), [], () => serverOf({ "/Eager": Eager })["/Eager"](0));

    expect([await ask("/a"), await ask("/b")]).toEqual([["none", "/a"], ["none", "/b"]]);
  });

  it("will throw if a class has no static server, or one returning no function", () => {
    expect(() => serverOf({ "/a/Note": Note, "/a/Lost": Lost })).toThrow("/a/Lost: Lost has no static server()");
    expect(() => serverOf({ "/a/gone": undefined })).toThrow("/a/gone: gone has no static server()");
    expect(() => serverOf({ "/a/Bare": { server: () => ({}) } })).toThrow("/a/Bare: Bare's static server() must return the function answering its requests.");
  });
});
