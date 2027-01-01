import { NotFound } from '@expressive/rpc';
import { Route } from '@expressive/url';

const DEV = !!(import.meta as { env?: { DEV?: boolean } }).env?.DEV;

/** The `Route` around an app's pages: the screens for an address nothing matches and an error nothing caught. */
export class Root extends Route {
  catch(error: Error): Promise<void> | void {
    if (error instanceof NotFound) {
      this.fallback = <view style={{ padding: 24, gap: 12 }}><text>Not found</text><button onTap={() => this.router.go('/')}>Home</button></view>;
      return;
    }

    console.error(error);

    return new Promise<void>((retry) => {
      this.fallback = <view style={{ padding: 24, gap: 12 }}><text>Something went wrong</text>{DEV && <text>{error.message}</text>}<button onTap={retry}>Try again</button></view>;
    });
  }
}
