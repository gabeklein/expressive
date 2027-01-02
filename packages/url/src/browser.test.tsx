import { describe, expect, it, vi } from 'vitest';

import { act, browserRouter, location, mockPromise, renderAct, withWindow } from '../test.setup';
import { Context } from '@expressive/mvc';
import { Component } from '@expressive/mvc';
import { BrowserRouter } from './browser';
import { Router } from './router';
import { Route } from './route';

function gate() {
  const promise = Object.assign(mockPromise<void>(), { ready: false });
  promise.then(() => (promise.ready = true));
  return promise;
}

const release = (gate: Promise<void> & { resolve(): void }) =>
  act(async () => {
    gate.resolve();
    await gate;
  });

const step = (fn: () => void) =>
  act(async () => {
    fn();
    await Promise.resolve();
  });

const Status = () => <b>{BrowserRouter.get().navigating ? 'busy' : 'idle'}</b>;

describe('BrowserRouter', () => {
  const router = browserRouter();

  it('initializes from window.location', () => {
    window.history.replaceState(null, '', '/foo?from=start#intro');
    expect(router.current.path).toBe('/foo');
    expect(router.current.hash).toBe('#intro');
    expect(router.current.url).toBe('/foo?from=start#intro');
  });

  it.each([
    ['will push history on go', false, 1],
    ['will replace history on go with replace', true, 0]
  ])('%s', async (_, replace, added) => {
    const before = window.history.length;
    await act(async () => router.current.go('/bar', replace));
    expect(router.current.path).toBe('/bar');
    expect(window.location.pathname).toBe('/bar');
    expect(window.history.length).toBe(before + added);
  });

  it.each([
    ['go', () => router.current.go('/page?x=a b#top')],
    ['a query write', () => router.current.query.set('x', 'a b')],
    ['writes that cancel out', () => {
      router.current.query.set('x', 'c');
      router.current.query.set('x', 'a b');
    }]
  ])('will not push the address already showing on %s', async (_, move) => {
    await act(() => window.history.pushState(null, '', '/page?x=a%20b#top'));
    const before = window.history.length;

    await act(move);
    expect(window.history.length).toBe(before);

    await act(() => router.current.query.set('x', 'c'));
    expect(window.location.search).toBe('?x=c');
    expect(window.history.length).toBe(before + 1);
  });

  it('will push once for a go and a replace before it lands', async () => {
    const before = window.history.length;

    await act(async () => {
      router.current.go('/bar?a=1');
      router.current.go('/bar?a=2', true);
    });

    expect(window.location.search).toBe('?a=2');
    expect(window.history.length).toBe(before + 1);
  });

  it('will update path on popstate', async () => {
    await act(() => {
      window.history.pushState(null, '', '/elsewhere');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(router.current.path).toBe('/elsewhere');
  });

  it.each([
    ['will notice external history.pushState', 'pushState'],
    ['will notice external history.replaceState', 'replaceState']
  ] as const)('%s', async (_, method) => {
    await act(() => window.history[method](null, '', '/external#section'));
    expect(router.current.path).toBe('/external');
    expect(router.current.hash).toBe('#section');
  });

  it('will write query and fragment to location on go', async () => {
    await act(async () => router.current.go('/results?q=hello#answer'));
    expect(window.location.pathname).toBe('/results');
    expect(window.location.search).toBe('?q=hello');
    expect(window.location.hash).toBe('#answer');
    expect(router.current.url).toBe('/results?q=hello#answer');
    expect(router.current.query.get('q')).toBe('hello');

    await act(() => window.history.pushState(null, '', '/results'));
    expect(router.current.url).toBe('/results');
  });

  it('will not re-push when external navigation uses non-canonical encoding', async () => {
    const len = window.history.length;
    await act(() => window.history.pushState(null, '', '/enc?q=a%20b'));
    await router.current.set();

    expect(router.current.query.get('q')).toBe('a b');
    expect(window.history.length).toBe(len + 1);
  });

  it('will push to window.history when writing a query param', async () => {
    await act(() => router.current.go('/page?x=1#results'));
    router.current.query.set('x', '9');
    await router.current.set();

    expect(window.location.search).toBe('?x=9');
    expect(window.location.pathname).toBe('/page');
    expect(window.location.hash).toBe('#results');
  });

  it('will push to window.history when writing hash', async () => {
    await act(() => router.current.go('/page?x=1#intro'));
    await router.current.set();
    const before = window.history.length;

    router.current.hash = '#details';
    await router.current.set();

    expect(window.location.pathname).toBe('/page');
    expect(window.location.search).toBe('?x=1');
    expect(window.location.hash).toBe('#details');
    expect(window.history.length).toBe(before + 1);
  });

  it('will synchronize native hash changes', async () => {
    await act(() => {
      window.location.hash = '#native';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(router.current.hash).toBe('#native');
    expect(router.current.url).toBe('/#native');
  });

  it('will delegate normalized back and go deltas to window.history', () => {
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => {});

    router.current.back();
    router.current.go(2.9);
    router.current.go(0);
    router.current.go(Number.NaN);

    expect(go).toHaveBeenNthCalledWith(1, -1);
    expect(go).toHaveBeenNthCalledWith(2, 2);
    expect(go).toHaveBeenCalledTimes(2);

    go.mockRestore();
  });

  it('will remove history listeners on destroy', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    router.current.set(null);
    expect(remove).toHaveBeenCalledWith('popstate', expect.any(Function));
    expect(remove).toHaveBeenCalledWith('hashchange', expect.any(Function));
    remove.mockRestore();
  });

  it('will start at / without a window', () => {
    withWindow(undefined, () => {
      const server = BrowserRouter.new();
      expect(server.path).toBe('/');
      server.set(null);
    });
  });

  it('will throw where window has no location (React Native)', () => {
    withWindow(Object.create(null), () => {
      expect(typeof window).not.toBe('undefined');
      expect(() => BrowserRouter.new()).toThrow(/pathname/);
    });
  });
});

describe('history patch', () => {
  it('will notice external pushState after an earlier router is destroyed', async () => {
    location('/');

    const first = new Context({ BrowserRouter });
    const second = new Context({ BrowserRouter });

    first.pop();
    await act(() => window.history.pushState(null, '', '/after'));

    expect(second.get(BrowserRouter).path).toBe('/after');
    second.pop();
  });

  it('will restore history once every router is destroyed', () => {
    const { pushState, replaceState } = window.history;
    const router = BrowserRouter.new();

    expect(window.history.pushState).not.toBe(pushState);
    router.set(null);

    expect(window.history.pushState).toBe(pushState);
    expect(window.history.replaceState).toBe(replaceState);
  });
});

describe('BrowserRouter navigation settlement', () => {
  it('will not report the initial browser synchronization as navigation', () => {
    location('/initial?x=1#intro');
    const router = BrowserRouter.new();

    expect(router.url).toBe('/initial?x=1#intro');
    expect(router.navigating).toBe(false);

    router.set(null);
  });

  it('will keep the latest page and address when navigations settle out of order', async () => {
    location('/');

    const a = gate();
    const b = gate();
    let router!: BrowserRouter;

    const A = () => {
      if (!a.ready) throw a;
      return <h1>a</h1>;
    };
    const B = () => {
      if (!b.ready) throw b;
      return <h1>b</h1>;
    };

    const view = await renderAct(
      <BrowserRouter is={(value) => void (router = value)}>
        <Route>
          <Route to="" as={() => <h1>home</h1>} />
          <Route to="a" fallback={<i>loading</i>} as={A} />
          <Route to="b" fallback={<i>loading</i>} as={B} />
        </Route>
      </BrowserRouter>
    );

    await step(() => router.go('/a'));
    await step(() => router.go('/b'));
    expect(view.container.textContent).toBe('home');
    expect(window.location.pathname).toBe('/');

    await release(b);
    expect(view.container.textContent).toBe('b');
    expect(window.location.pathname).toBe('/b');

    await release(a);
    expect(view.container.textContent).toBe('b');
    expect(window.location.pathname).toBe('/b');
  });

  it('will route direct query writes through navigation settlement', async () => {
    location('/page');

    const pending = gate();
    let router!: BrowserRouter;

    const Page = () => {
      const value = BrowserRouter.get().query.get('x');
      if (value && !pending.ready) throw pending;
      return <h1>{value || 'empty'}</h1>;
    };

    const view = await renderAct(
      <BrowserRouter is={(value) => void (router = value)}>
        <Status />
        <Route to="page" as={Page} />
      </BrowserRouter>
    );
    expect(view.container.textContent).toBe('idleempty');

    await step(() => router.query.set('x', '1'));
    expect(view.container.textContent).toBe('busyempty');
    expect(window.location.search).toBe('');

    await release(pending);
    expect(view.container.textContent).toBe('idle1');
    expect(window.location.search).toBe('?x=1');
  });

  it('will leave a field as typed while its page is held, where the same address is asked for again', async () => {
    location('/page?q=ab');

    const loading = gate();

    const Page = () => {
      const route = Route.get();
      const q = route.query.get('q');

      if (q !== 'ab' && !loading.ready) throw loading;
      return <input value={q} onInput={(event) => route.go('?q=' + event.currentTarget.value, true)} />;
    };

    const { container } = await renderAct(<BrowserRouter><Route to="page" as={Page} /></BrowserRouter>);
    const input = container.querySelector('input')!;

    for (const value of ['xab', 'xab', 'xyab']) {
      await act(async () => {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(() => vi.runAllTimersAsync());
      expect(input.value).toBe(value);
    }

    await release(loading);
    expect(input.value).toBe('xyab');
  });

  describe('with work applied later', () => {
    /** As `document.startViewTransition` does, running each callback once told to. */
    const staged: (() => void)[] = [];

    class Later extends BrowserRouter {
      protected async navigate(work: () => void) {
        await new Promise<void>((resolve) => staged.push(resolve));
        return super.navigate(work);
      }
    }

    async function field() {
      location('/page?q=ab');
      staged.length = 0;

      const Page = () => {
        const route = Route.get();
        const type = (event: { currentTarget: HTMLInputElement }) => route.go('?q=' + event.currentTarget.value, true);

        return <input value={route.query.get('q')} onInput={type} />;
      };

      const { container } = await renderAct(<Later><Route to="page" as={Page} /></Later>);
      const input = container.querySelector('input')!;

      const type = (value: string) => act(async () => {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });

      return { input, type, apply: (index: number) => act(async () => staged.at(index)!()) };
    }

    it('will leave a field bound to the query as typed', async () => {
      const { apply, input, type } = await field();

      await type('xab');
      expect(input.value).toBe('xab');

      await apply(0);
      expect(input.value).toBe('xab');
      expect(window.location.search).toBe('?q=xab');
    });

    it('will leave it so where a navigation is overtaken, or never applied', async () => {
      const { apply, input, type } = await field();

      await type('xab');
      await type('xyab');
      await type('xyzab');
      await apply(1);
      expect(input.value).toBe('xyzab');

      await apply(2);
      expect(input.value).toBe('xyzab');
      expect(window.location.search).toBe('?q=xyzab');
    });

    it('will not wait on another router', async () => {
      const { apply, input, type } = await field();

      class Stuck extends Router {
        protected navigate() {
          return new Promise<void>(() => {});
        }
      }

      const other = Stuck.new();

      await type('xab');
      await step(() => window.history.pushState(null, '', '/page?q=ab'));
      await step(() => other.go('/elsewhere'));
      await apply(-1);
      expect(input.value).toBe('ab');
      other.set(null);
    });

    it('will put it back where its navigation never lands and another leaves the query as it was', async () => {
      const { apply, input, type } = await field();

      await type('xab');
      await step(() => window.history.pushState(null, '', '/page?q=ab'));
      expect(input.value).toBe('xab');

      await apply(-1);
      expect(input.value).toBe('ab');
    });
  });

  it('will report navigation for a provided router', async () => {
    location('/');

    const pending = gate();
    const router = BrowserRouter.new();

    const Slow = () => {
      if (!pending.ready) throw pending;
      return <h1>slow</h1>;
    };

    const view = await renderAct(
      <Component for={router}>
        <Status />
        <Route>
          <Route to="" as={() => <h1>home</h1>} />
          <Route to="slow" as={Slow} />
        </Route>
      </Component>
    );

    await step(() => router.go('/slow'));
    expect(view.container.textContent).toBe('busyhome');

    await release(pending);
    expect(view.container.textContent).toBe('idleslow');
    router.set(null);
  });

  it('will not let an older go undo browser-driven navigation', async () => {
    location('/');

    const go = mockPromise<void>();
    const external = mockPromise<void>();
    const gates = [go, external];

    class Test extends BrowserRouter {
      protected navigate(work: () => void) {
        const gate = gates.shift()!;
        gate.then(work);
        return gate;
      }
    }

    const router = Test.new();
    router.go('/slow');
    window.history.pushState(null, '', '/external');

    expect(router.path).toBe('/');
    expect(window.location.pathname).toBe('/external');

    external.resolve();
    await external;
    await Promise.resolve();

    expect(router.path).toBe('/external');

    go.resolve();
    await go;
    await Promise.resolve();

    expect(router.path).toBe('/external');
    expect(window.location.pathname).toBe('/external');

    router.set(null);
  });
});
