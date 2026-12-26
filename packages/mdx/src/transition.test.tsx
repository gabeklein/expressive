// @vitest-environment happy-dom

import { Component } from '@expressive/mvc';
import { render } from '@expressive/dom';
import { Route } from '@expressive/dev';
import { BrowserRouter } from '@expressive/router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Compiled, Prose } from '.';

const settle = (time = 40) =>
  new Promise((resolve) => setTimeout(resolve, time));
const page = (id: string) => () => (
  <Compiled toc={[]}>
    <p>{id}</p>
  </Compiled>
);

function lazy(id: string) {
  const Page = page(id);
  let loaded = false;
  let loading: Promise<void> | undefined;

  return class Load extends Component {
    fallback = false;

    render() {
      if (!loaded)
        throw (loading ??= settle(10).then(() => {
          loaded = true;
        }));

      return <Page />;
    }
  };
}

const [B, C, D] = [page('b'), lazy('c'), lazy('d')];
const A = page('a');

const log: string[] = [];
let started = 0;
let still = false;
const text = () => document.body.textContent + ' ' + router?.path;

let router: BrowserRouter;
let unmount: () => void;

beforeEach(async () => {
  Object.assign(document, {
    startViewTransition(update: () => Promise<void>) {
      started++;

      const done = settle(5).then(() => {
        log.push('from ' + text());
        return update();
      });

      done.then(() => log.push('to ' + text()));
      return { ready: done.then(() => Promise.reject()) };
    }
  });
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('matchMedia', () => ({ matches: still }));
  still = false;
  history.replaceState(null, '', '/docs/a');
  document.body.innerHTML = '<div></div>';
  unmount = render(
    <BrowserRouter is={(is: BrowserRouter) => void (router = is)}>
      <Prose to="docs">
        <Route to="a" as={A} label="A" />
        <Route to="b" as={B} label="B" />
        <Route to="c" as={C} label="C" />
        <Route to="more">
          <Route to="d" as={D} label="D" />
        </Route>
      </Prose>
    </BrowserRouter>,
    document.body.firstElementChild!
  );
  await settle();
});

afterEach(() => {
  unmount();
  log.length = 0;
  started = 0;
  vi.unstubAllGlobals();
  delete (document as any).startViewTransition;
});

it.each(['b', 'c', 'more/d'])(
  'will hold the page shown until its picture is taken - %s',
  async (to) => {
    const name = to.slice(-1);

    expect(log).toEqual([]);
    router.go('/docs/' + to);
    await settle(100);
    expect(log).toEqual([
      'from Aa /docs/' + to,
      `to ${name.toUpperCase()}${name} /docs/${to}`
    ]);
  }
);

it('will move on when another page is asked for before one shows', async () => {
  router.go('/docs/b');
  await settle(2);
  router.go('/docs/a');
  await settle(100);
  expect(text()).toBe('Aa /docs/a');

  router.go('/docs/b');
  await settle(100);
  expect(log.at(-1)).toBe('to Bb /docs/b');
});

it('will not animate a link within the page, nor for a reader who asks for less motion', async () => {
  router.go('/docs/a#there');
  await settle();
  expect(started).toBe(0);

  still = true;
  router.go('/docs/b');
  await settle();
  expect(text()).toBe('Bb /docs/b');
  expect(started).toBe(0);
});
