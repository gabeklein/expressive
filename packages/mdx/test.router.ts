import { BrowserRouter as Browser, Router as Base } from '@expressive/url';
import { Router as Dev } from '@expressive/web';

const files = (Dev as any)[Symbol.for('@expressive/dev#files')];

/** Shows its routes as those a file router generated. */
export class Router extends Base {
  render(props?: {}) {
    files((this.props as { children?: unknown }).children);
    return super.render(props);
  }
}

export class BrowserRouter extends Browser {
  render(props?: {}) {
    files((this.props as { children?: unknown }).children);
    return super.render(props);
  }
}
