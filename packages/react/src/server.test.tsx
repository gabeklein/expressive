import { describe, it, expect, vi } from 'vitest';
import { PassThrough } from 'node:stream';
import { Suspense, type ReactNode } from 'react';
import { renderToPipeableStream, renderToString } from 'react-dom/server';
import { render } from '@testing-library/react';
import { collect, flushMicrotasks, reactOnly, suspender } from '../test.setup';
import { Context, get, has, Model } from '@expressive/mvc';
import '.';
import { Component } from '@expressive/mvc';

function onServer<T>(fn: () => T): T {
  const saved = (globalThis as any).window;
  try {
    delete (globalThis as any).window;
    expect(typeof window).toBe('undefined');
    return fn();
  } finally {
    (globalThis as any).window = saved;
  }
}

describe('server render', () => {
  it('will run new() and render state', () => {
    let ran = false;
    class Store extends Component {
      value = 5;
      protected new() {
        ran = true;
        return () => {};
      }
      render() {
        return <span>{this.value}</span>;
      }
    }

    expect(onServer(() => renderToString(<Store />))).toContain('>5<');
    expect(ran).toBe(true);
  });

  it('will not run an effect from new()', async () => {
    const effect = vi.fn();

    class Store extends Component {
      protected new() {
        this.get(effect);
      }

      render() {
        return <span>hello</span>;
      }
    }

    expect(onServer(() => renderToString(<Store />))).toContain('hello');

    await flushMicrotasks();
    expect(effect).not.toBeCalled();
  });

  it('will not run ready handlers or resolve readiness', async () => {
    const ready = vi.fn();
    const resolved = vi.fn();
    let store!: Store;

    class Store extends Component {
      render() {
        return <span>hello</span>;
      }
    }

    Store.on({ ready });

    expect(onServer(() => renderToString(<Store is={(s: Store) => void (store = s)} />))).toContain('hello');

    store.get(() => {}).then(resolved, () => {});

    await flushMicrotasks();
    expect(ready).not.toBeCalled();
    expect(resolved).not.toBeCalled();
  });

  it('will end a request by popping its root context', async () => {
    const order: string[] = [];
    const rejected = vi.fn();
    let app!: App;
    let store!: Store;

    class Store extends Component {
      protected new() {
        return () => void order.push('store');
      }

      render() {
        return <span>store</span>;
      }
    }

    class App extends Component {
      protected new() {
        return () => void order.push('app');
      }

      render() {
        return <Store is={(s: Store) => void (store = s)} />;
      }
    }

    expect(onServer(() => renderToString(<App is={(a: App) => void (app = a)} />))).toContain('store');

    store.get(() => {}).then(undefined, rejected);
    Context.get(app)!.pop();

    await flushMicrotasks();
    expect(order).toEqual(['store', 'app']);
    expect(rejected).toBeCalledWith(expect.objectContaining({ message: `${store} is destroyed.` }));
  });

  it('will isolate provided state per request', () => {
    class Session extends Model {
      user = 'anon';
    }
    const Show = () => <b>{Session.get().user}</b>;

    const [r1, r2] = onServer(() => [
      renderToString(
        <Component for={Session} user="alice">
          <Show />
        </Component>
      ),
      renderToString(
        <Component for={Session} user="bob">
          <Show />
        </Component>
      )
    ]);

    expect(r1).toContain('alice');
    expect(r2).toContain('bob');
    expect(r2).not.toContain('alice');
  });

  it('will share an instance held in root across requests', () => {
    class Flags extends Model {
      enabled = false;
    }
    const Show = () => <i>{String(Flags.get().enabled)}</i>;

    onServer(() => {
      const flags = Flags.new(Context.root);
      const a = renderToString(<Show />);

      flags.enabled = true;

      expect(a).toContain('false');
      expect(renderToString(<Show />)).toContain('true');

      flags.set(null);
    });
  });

  reactOnly.it('will keep what root holds when a request is popped at its base', () => {
    class Flags extends Model {}
    let page!: Component;

    onServer(() => {
      const flags = Flags.new(Context.root);

      renderToString(<Component is={(is: Component) => void (page = is)}>{null}</Component>);
      Context.get(page)!.parent!.pop();

      expect(Context.root.get(Flags)).toBe(flags);
      flags.set(null);
    });
  });

  it('will not add to a request a pool member which root provides', () => {
    class Row extends Model {}
    class Table extends Component {
      rows = has(Row);

      render() {
        this.rows.add(shared);
        added(Context.get(this.is).provide.get(Row));
        return <i>{String(this.rows.has(shared))}</i>;
      }
    }

    const added = vi.fn();
    const shared = new Row();

    onServer(() => {
      const remove = Context.root.add(shared, true);

      expect(renderToString(<Table />)).toContain('true');
      expect(added).toBeCalledWith(undefined);

      remove();
    });
  });
});

reactOnly.describe('streamed render', () => {
  class Cart extends Model {
    user = 'ada';
  }

  const Badge = () => <b>{Cart.get().user}</b>;

  async function stream(node: ReactNode) {
    const output = new PassThrough();
    const html = output.setEncoding('utf8').toArray().then((chunks) => chunks.join(''));

    const abort = await new Promise<() => void>((ready) => {
      const { abort, pipe } = renderToPipeableStream(node, {
        onError() {},
        onShellReady() {
          pipe(output);
          ready(abort);
        }
      });
    });

    return { abort, html };
  }

  /** React's context keeps the value it rendered last, so another request replaces it. */
  async function released() {
    await (await stream(<Component />)).html;
    await collect();
  }

  it('will keep an instance while content beneath it waits', async () => {
    const { Wait, resolve } = suspender();
    const Late = () => Wait() || <Badge />;

    const { html } = await stream(
      <Component for={Cart}>
        <Suspense>
          <Late />
        </Suspense>
      </Component>
    );

    await collect();
    resolve();

    expect(await html).toContain('<b>ada</b>');
  });

  it('will keep a finished component while the rest of its request waits', async () => {
    class Tab extends Component {}
    class Tabs extends Component {
      tabs = get(Tab, true);
    }

    const { Wait, resolve } = suspender();
    const Late = () => Wait() || <b>{Tabs.get().tabs.length}</b>;

    const { html } = await stream(
      <Tabs>
        <Tab />
        <Suspense>
          <Late />
        </Suspense>
      </Tabs>
    );

    await collect();
    resolve();

    expect(await html).toContain('<b>1</b>');
  });

  class Flags extends Model {
    enabled = true;
  }

  class Effects extends Cart {
    flags = get(Flags);

    protected new() {
      this.get(() => {});
    }
  }

  class Reader extends Cart {
    flags = get(Flags);

    get enabled() {
      return this.flags.enabled;
    }

    protected new() {
      void this.enabled;
    }
  }

  it.each([Effects, Reader])('will let go of %s once its request is aborted, and not before', async (Type) => {
    const { Wait, resolve } = suspender();
    let ref!: WeakRef<Cart>;

    Flags.new(Context.root);

    async function visit() {
      const { abort, html } = await stream(
        <Component for={Type} is={(is: Cart) => void (ref = new WeakRef(is))}>
          <Suspense>
            <Wait />
          </Suspense>
        </Component>
      );

      await collect();
      expect(ref.deref()?.get(null)).toBe(false);

      abort();
      resolve();
      await html;
    }

    await visit();
    await released();

    expect(ref.deref()).toBeUndefined();
  });

  it('will destroy an instance which outlives its request, and not before', async () => {
    const { Wait, resolve } = suspender();
    let cart!: Cart;

    const { html } = await stream(
      <Component for={Cart} is={(is) => void (cart = is)}>
        <Suspense>
          <Wait />
        </Suspense>
      </Component>
    );

    await collect();
    expect(cart.get(null)).toBe(false);

    resolve();
    await html;
    await released();

    expect(cart.get(null)).toBe(true);
  });
});

it('will destroy an instance on unmount from a client renderer without a window', async () => {
  const destroyed = vi.fn();

  class Test extends Component {
    protected new() {
      vi.stubGlobal('window', undefined);
      return destroyed;
    }

    render() {
      vi.unstubAllGlobals();
      return null;
    }
  }

  const { unmount } = render(<Test />);

  unmount();
  await flushMicrotasks();

  expect(destroyed).toBeCalled();
});
