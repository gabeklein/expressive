import { render } from "@expressive/dom";
import { jsx } from "@expressive/dom/jsx-runtime";
import "@expressive/url";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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

/** The OpenAPI document of a project of `files`, read with the TypeScript installed here as `compiler`. */
export async function described(files: Record<string, string>, compiler = "typescript", tsconfig: object | null = {}) {
  const { describe } = await import("./src/openapi/document");
  const { scanApi } = await import("./src/vite/api");
  const root = fixture(files, compiler, tsconfig);

  return describe(root, { prefix: "/api", routes: scanApi(root).routes });
}

/** A project of `files` on disk until the test ends, its packages' types read from their source. */
export function fixture(files: Record<string, string>, compiler = "typescript", tsconfig: object | null = {}) {
  const packages = fileURLToPath(new URL("../", import.meta.url));
  const installed = (id: string) => dirname(createRequire(import.meta.url).resolve(`${id}/package.json`));
  const root = realpathSync(mkdtempSync(join(tmpdir(), "openapi-")));
  const compilerOptions = {
    target: "es2022",
    module: "esnext",
    moduleResolution: "bundler",
    lib: ["es2023", "dom", "dom.iterable"],
    types: [],
    paths: { "@expressive/*": [`${packages}*/src`], "@expressive/dev/server": [`${packages}dev/src/server`], "@expressive/mvc/host": [`${packages}mvc/src/host`] },
    ...tsconfig,
  };

  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "node_modules"));
  symlinkSync(installed("zod"), join(root, "node_modules/zod"));
  if (compiler) symlinkSync(installed(compiler), join(root, "node_modules/typescript"));

  for (const [path, source] of Object.entries({ ...(tsconfig && { "tsconfig.json": JSON.stringify({ compilerOptions, include: ["."] }) }), ...files })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), source);
  }

  return root;
}
