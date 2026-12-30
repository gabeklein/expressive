import { AsyncLocalStorage } from "node:async_hooks";

import { Model, set } from "@expressive/mvc";
import { expect, it, vi } from "vitest";

import { outline, type Parts } from "./document";

const parts = (render: Parts["render"]): Parts => ({ App: "app", Model: Model as unknown as Parts["Model"], jsx: (type, props) => ({ type, props }), render, alone: false });

class Broken extends Model {
  value = set(async () => { throw new Error("broke"); }, true);
}

it("will give up on a document that doesn't settle", async () => {
  const pending = outline(parts((_, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)))), 10);

  await expect(pending).rejects.toThrow("It did not settle within 0.01s.");
});

it("will fail for a Model of its own render, leaving the errors of others alone", async () => {
  const passed: unknown[] = [];
  const stop = Model.on({ catch: error => void passed.push(error) });
  let start!: () => void;
  const outside = new Promise<void>(resolve => (start = resolve)).then(() => void Broken.new());

  await outline(parts(async (_, { signal }) => {
    start();
    await outside;
    await vi.waitFor(() => expect(passed).toEqual([new Error("broke")]));
    expect(signal.aborted).toBe(false);
    Broken.new();
    await vi.waitFor(() => expect(signal.reason).toEqual(new Error("broke")));
    expect(passed).toHaveLength(1);
  }));

  stop();
});

it("will fail for an error the bundle's own listener takes first", async () => {
  const scope = new AsyncLocalStorage<object>();
  const render: Parts["render"] = async (_, { signal }) => {
    Object.assign(scope.getStore()!, { failed: [new Error("broke")] });
    signal.throwIfAborted();
  };

  await expect(outline({ ...parts(render), scope })).rejects.toThrow("broke");
});
