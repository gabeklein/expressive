import { NotFound } from '@expressive/rpc';
import { Route } from '@expressive/url';

const DEV = !!(import.meta as { env?: { DEV?: boolean } }).env?.DEV;

/** The `Route` around an app's pages: the screens for an address nothing matches and an error nothing caught. */
export class Root extends Route {
  catch(error: Error): Promise<void> | void {
    if (error instanceof NotFound) {
      this.fallback = <stackLayout padding={24}><label text="Not found" /><button text="Home" onTap={() => this.router.go('/')} /></stackLayout>;
      return;
    }

    console.error(error);

    return new Promise<void>((retry) => {
      this.fallback = <stackLayout padding={24}><label text="Something went wrong" />{DEV && <label textWrap text={error.message} />}<button text="Try again" onTap={() => retry()} /></stackLayout>;
    });
  }
}
