import { afterEach, expect, it, vi } from "vitest";

import { survive, unhandled } from "./survive";

afterEach(() => {
  process.off("unhandledRejection", unhandled);
  vi.restoreAllMocks();
});

it("will log a refused statement nobody awaits, and leave other rejections to end the process", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const refused = Object.assign(new Error("ended"), { [Symbol.for("@expressive/orm.refused")]: "Note insert" });
  const count = vi.spyOn(process, "listenerCount").mockReturnValue(1);

  unhandled(refused);
  expect(error.mock.calls).toEqual([["Refused a Note insert nobody awaits:", refused]]);

  expect(() => unhandled(new Error("plain"))).toThrow("plain");
  expect(() => unhandled(undefined)).toThrow();

  count.mockReturnValue(2);
  unhandled(new Error("plain"));
  expect(error).toHaveBeenCalledTimes(1);
});

it("will listen once", () => {
  const on = vi.spyOn(process, "on");

  survive();
  survive();
  expect(on.mock.calls).toEqual([["unhandledRejection", unhandled]]);
});
