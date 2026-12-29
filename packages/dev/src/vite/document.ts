import { AsyncLocalStorage } from "node:async_hooks";

import { UNMATCHED } from "./project";

const SETTLE = 5_000;

/** A path only the root route answers - one word, which a platform finds in what was made from it. */
const NOWHERE = "/expressivenowhere";

/** The app as generated code hands it over to be rendered here. */
export interface Parts {
  App: unknown;
  Model: { on(events: object): () => void };
  jsx(type: unknown, props: object): unknown;
  render(node: unknown, options: { signal: AbortSignal; document: true }): Promise<unknown>;
  /** The app has one page, whose component is also what surrounds it. */
  alone: boolean;
  /** Where the bundle's call stubs find the render they stop. */
  scope?: AsyncLocalStorage<object>;
}

/** Exports the `Parts` of `app`, an expression, from a module with the rest in scope. */
export const partsOf = (app: string, alone: boolean, scope = "") => `export const document = { App: ${app}, Model, jsx, render, alone: ${alone}${scope && ", scope"} };\n`;

/** The module dev reads the `Parts` from. */
export const documentEntry = (platform: string, app: string, alone: boolean) => `\
import { Model } from "@expressive/mvc";
import { render } from "${platform}/render";
import { jsx } from "${platform}/jsx-runtime";
import App from ${JSON.stringify(app)};

${partsOf("App", alone)}`;

/** What surrounds every page, as the platform's `/render` resolves it - `undefined` if only a page would render. Rejects with the first error. */
export async function outline({ App, Model, jsx, render, alone, scope = new AsyncLocalStorage() }: Parts, settle = SETTLE): Promise<unknown> {
  const path = alone ? "/" : NOWHERE;
  const abort = new AbortController();
  const mark = {
    abort,
    path,
    done: false,
    set failed([error]: [unknown]) {
      abort.abort(error);
    },
  };
  const own = new WeakSet<object>();
  const stop = Model.on({
    setup(self: object) {
      if (scope.getStore() === mark) own.add(self);
    },
    catch(this: object, error: unknown, kind: string) {
      if (kind == "dead" || kind == "unused" || !own.has(this)) return error;

      abort.abort(error);
    },
  });
  const timer = setTimeout(() => abort.abort(new Error(`It did not settle within ${settle / 1000}s.`)), settle);

  try {
    return await scope.run(mark, () => render(jsx(App, { path }), { signal: abort.signal, document: true }));
  } catch (error) {
    if ((error as Record<symbol, unknown> | undefined)?.[Symbol.for(UNMATCHED)]) return;
    throw error;
  } finally {
    mark.done = true;
    clearTimeout(timer);
    stop();
  }
}
