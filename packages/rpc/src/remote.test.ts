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
  class Plain {}

  it("will answer for a class through its static serve, bound to the class", () => {
    const { calls } = serve({ "/admin/notes/Note": Note });

    expect(calls["/admin/notes/Note"]("hi")).toEqual(["Note", "hi"]);
  });

  it("will list an Error class without the static by its exported name", () => {
    expect(serve({ "/todos/Gone": Lost, "/Root": Lost })).toEqual({ calls: {}, errors: { Gone: Lost, Root: Lost } });
  });

  it("will throw if two Error classes are exported by one name", () => {
    expect(() => serve({ "/a/Lost": Lost, "/b/Note": Note, "/b/Lost": Lost })).toThrow("/a/Lost and /b/Lost both export an error class Lost - rename one where it is exported.");
    expect(serve({ "/a/Note": Note, "/b/Note": Note, "/a/toString": Lost }).errors).toEqual({ toString: Lost });
  });

  it("will leave any other class on the server", () => {
    expect(serve({ "/a/Plain": Plain, "/a/gone": undefined })).toEqual({ calls: {}, errors: {} });
  });
});
