import * as dev from '@expressive/dev';
import * as devRuntime from '@expressive/dev/jsx-dev-runtime';
import * as runtime from '@expressive/dev/jsx-runtime';
import { expect, it } from 'vitest';

import * as web from '.';
import * as webDevRuntime from './jsx-dev-runtime';
import * as webRuntime from './jsx-runtime';

it("will export everything of dev's but its settings and env", () => {
  const { config, env, ...pages } = dev;

  expect({ ...web }).toEqual(pages);
});

it("will share dev's JSX runtimes", () => {
  expect({ ...webRuntime }).toEqual({ ...runtime });
  expect({ ...webDevRuntime }).toEqual({ ...devRuntime });
});

it('will type a page', () => {
  class Page extends web.Route {
    count = 1;

    protected Index(): web.JSX.Element {
      return <web.Link to="/next">{this.count}</web.Link>;
    }
  }

  expect(Page.prototype).toBeInstanceOf(dev.Route);
});
