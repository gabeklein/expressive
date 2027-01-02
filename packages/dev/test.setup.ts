import { render } from "@expressive/dom";
import { jsx } from "@expressive/dom/jsx-runtime";
import "@expressive/url";
import { statSync } from "node:fs";
import { afterEach, onTestFinished, vi } from "vitest";

// Servers under test load mvc from source, a copy for each beside this process's own - kept off the list
// by which rpc refuses a gate. A test of that refusal sets a list of its own.
Object.assign(globalThis, { [Symbol.for("@expressive/mvc")]: Object.assign([], { push: () => 0 }) });

// Imported up front, not inside mount(): a cold load of the dom and router sources under
// coverage can outlast the first test's timeout when every package runs at once.

let release: (() => void) | undefined;

afterEach(() => {
  release?.();
  release = undefined;
  if (typeof document !== "undefined") document.body.replaceChildren();
});

export async function mount(Type: any) {
  const container = document.createElement("div");
  release?.();
  document.body.append(container);
  release = render(jsx(Type, {}), container);
  await settle();
  return container;
}

const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));

export const settle = () => tick().then(tick);

export const location = (path: string) => window.history.replaceState(null, "", path);

/** Calls `save` once what is under test waits `ms` for `file`, its clock held at the last save until then, so a stall never makes the file look settled. */
export function saveOnWait(ms: number, file: string, save: () => void) {
  const saved = vi.fn(save);
  const wait = globalThis.setTimeout;
  const last = statSync(file, { throwIfNoEntry: false });
  const clock = last && vi.spyOn(Date, "now").mockReturnValue(last.mtimeMs);
  const timers = vi.spyOn(globalThis, "setTimeout").mockImplementation(((done: () => void, after?: number) => {
    if (after === ms) {
      restore();
      saved();
    }

    return wait(done, after);
  }) as typeof setTimeout);
  const restore = () => {
    clock?.mockRestore();
    timers.mockRestore();
  };

  onTestFinished(restore);

  return saved;
}
