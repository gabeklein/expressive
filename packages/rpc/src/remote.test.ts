import { describe, expect, it } from "vitest";

import { serve } from "./remote";

describe("serve", () => {
  class Base {
    static serve(body: unknown) {
      return [this.name, body];
    }
  }

  class Note extends Base {}
  class Lost extends Error {}

  it("will answer for a class through its static serve, bound to the class", () => {
    const served = serve({ "/admin/notes/Note": Note, "/Note": Note });

    expect(Object.keys(served)).toEqual(["/admin/notes/Note", "/Note"]);
    expect(served["/admin/notes/Note"]("hi")).toEqual(["Note", "hi"]);
  });

  it("will throw if a class has no static serve", () => {
    expect(() => serve({ "/a/Note": Note, "/a/Lost": Lost })).toThrow("/a/Lost: Lost has no static serve()");
    expect(() => serve({ "/a/gone": undefined })).toThrow("/a/gone: gone has no static serve()");
  });
});
