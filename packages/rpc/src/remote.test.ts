import { describe, expect, it, vi } from "vitest";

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

  it("will throw if a class has no static server, or one returning no function", () => {
    expect(() => serverOf({ "/a/Note": Note, "/a/Lost": Lost })).toThrow("/a/Lost: Lost has no static server()");
    expect(() => serverOf({ "/a/gone": undefined })).toThrow("/a/gone: gone has no static server()");
    expect(() => serverOf({ "/a/Bare": { server: () => ({}) } })).toThrow("/a/Bare: Bare's static server() must return the function answering its requests.");
  });
});
