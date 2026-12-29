/** @jsxImportSource @expressive/dom */

import { NotFound } from "@expressive/dev";
import { Route } from "@expressive/url";

const DEV = !!(import.meta as { env?: { DEV?: boolean } }).env?.DEV;

/** The `Route` around an app's pages: the screens for an address nothing matches and an error nothing caught. */
export class Root extends Route {
  catch(error: Error): Promise<void> | void {
    if (error instanceof NotFound) {
      this.fallback = <main><h1>404 - Not found</h1><p>No route matched.</p><a href="/">Home</a></main>;
      return;
    }

    console.error(error);

    return new Promise<void>(retry => {
      this.fallback = <main><h1>Something went wrong</h1>{DEV && <p>{error.message}</p>}<button onClick={() => retry()}>Try again</button><a href="/">Home</a></main>;
    });
  }
}
