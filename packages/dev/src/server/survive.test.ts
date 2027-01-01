import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { survive, unhandled } from "./survive";

const LISTENING = Symbol.for("@expressive/dev#survive");
const shared = globalThis as { [LISTENING]?: boolean };

beforeEach(() => void delete shared[LISTENING]);

afterEach(() => {
  process.off("unhandledRejection", unhandled);
  delete shared[LISTENING];
  vi.restoreAllMocks();
});

it("will log a refused statement nobody awaits", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const refused = Object.assign(new Error("ended"), { [Symbol.for("@expressive/orm.refused")]: "Note insert" });

  unhandled(refused);
  expect(error.mock.calls).toEqual([["Refused a Note insert nobody awaits:", refused]]);
});

it("will leave any other rejection to the app's listener, else to the runtime", async () => {
  const reject = vi.spyOn(Promise, "reject").mockImplementation(() => Promise.resolve() as Promise<never>);
  const count = vi.spyOn(process, "listenerCount").mockReturnValue(2);
  const plain = new Error("plain");

  survive();
  unhandled(plain);
  expect(reject).not.toHaveBeenCalled();

  count.mockReturnValue(1);
  unhandled(plain);
  unhandled(plain);
  expect(process.listeners("unhandledRejection")).toContain(unhandled);

  await null;
  expect(reject.mock.calls).toEqual([[plain], [plain]]);
  expect(process.listeners("unhandledRejection")).not.toContain(unhandled);

  await new Promise(resolve => setImmediate(resolve));
  expect(process.listeners("unhandledRejection").filter(one => one === unhandled)).toHaveLength(1);
});

it("will listen once in a process", () => {
  const on = vi.spyOn(process, "on");

  survive();
  survive();
  expect(on.mock.calls).toEqual([["unhandledRejection", unhandled]]);
});
