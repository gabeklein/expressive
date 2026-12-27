// @vitest-environment happy-dom

import { Component } from '@expressive/mvc';
import { render } from '@expressive/dom';
import { Route } from '@expressive/web';
import { BrowserRouter } from '@expressive/router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Compiled, Prose } from '.';

/** As the browser does, past the router's own patch of `history`. */
const travelTo = (path: string) => {
  History.prototype.replaceState.call(history, null, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
};

const settle = (time = 40) => vi.advanceTimersByTimeAsync(time);
const after = (time: number) =>
  new Promise((resolve) => setTimeout(resolve, time));

const page = (id: string) => () => (
  <Compiled toc={[{ depth: 2, id, title: id }]}>
    <p>{id}</p>
  </Compiled>
);

let data: Promise<void> | undefined;
let arrive: () => void;

function Data() {
  if (data) throw data;
  return <i>data</i>;
}

const Waits = () => (
  <Compiled toc={[]}>
    <p>w</p>
    <Data />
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
        throw (loading ??= after(10).then(() => {
          loaded = true;
        }));

      return <Page />;
    }
  };
}

const [B, C, D] = [page('b'), lazy('c'), lazy('d')];
const [A, X] = [page('a'), page('x')];

const log: string[] = [];
const ids = () => prose.toc.map(({ id }) => id);
const moving = () =>
  document.head.firstElementChild?.textContent?.includes('view-transition');

const ways: (string | undefined)[] = [];
let contents: string[];
let styled: boolean;
let started = 0;
let still = false;
const text = () => document.body.textContent + ' ' + router?.path;

let prose: Prose;
let router: BrowserRouter;
let unmount: () => void;

beforeEach(async () => {
  vi.useFakeTimers();
  Object.assign(document, {
    startViewTransition(update: () => Promise<void>) {
      started++;

      const done = after(5).then(() => {
        log.push('from ' + text());
        contents = ids();
        styled = !!moving();
        ways.push(
          /--mdx-way: (-?1)/.exec(
            document.head.firstElementChild!.textContent!
          )?.[1]
        );
        return update();
      });

      done.then(() => log.push('to ' + text()));
      return {
        ready: done.then(() => Promise.reject()),
        finished: done,
        skipTransition: () => log.push('skip')
      };
    }
  });
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('matchMedia', () => ({ matches: still }));
  still = false;
  history.replaceState(null, '', '/docs/a');
  document.body.innerHTML = '<div></div>';
  unmount = render(
    <BrowserRouter is={(is: BrowserRouter) => void (router = is)}>
      <Prose to="docs" is={(is: Prose) => void (prose = is)}>
        <Route to="a" as={A} label="A" />
        <Route to="b" as={B} label="B" />
        <Route to="c" as={C} label="C" />
        <Route to="w" as={Waits} label="W" />
        <Route to=":any" as={X} />
        <Route to="more">
          <Route to="d" as={D} label="D" />
        </Route>
      </Prose>
    </BrowserRouter>,
    document.body.firstElementChild!
  );
  await settle();
});

afterEach(async () => {
  unmount();
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  log.length = 0;
  ways.length = 0;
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

it('will keep the contents, and add its styles, only while a page is replaced', async () => {
  router.go('/docs/c');
  await settle(100);
  expect(contents).toEqual(['a']);
  expect(styled).toBe(true);
  expect(ids()).toEqual(['c']);
  expect(moving()).toBeFalsy();
});

it('will leave the page shown live while the next one waits for more', async () => {
  data = new Promise<void>((resolve) => (arrive = resolve)).then(
    () => (data = undefined)
  );
  router.go('/docs/w');
  await settle(250);
  expect(log).toEqual(['from Aa /docs/w', 'skip', 'to Aa /docs/w']);
  expect(ids()).toEqual(['a']);

  arrive();
  await settle();
  expect(text()).toBe('Wwdata /docs/w');
  expect(prose.toc).toEqual([]);
});

it('will let go of a page given up for another once its picture is taken', async () => {
  data = new Promise(() => {});
  router.go('/docs/w');
  await settle(20);
  expect(log).toEqual(['from Aa /docs/w']);

  data = undefined;
  router.go('/docs/b');
  await settle(20);
  expect(log).toContain('skip');
  await settle(200);
  expect(text()).toBe('Bb /docs/b');
  expect(ids()).toEqual(['b']);
});

it('will leave Back to the browser, which scrolls', async () => {
  router.go('/docs/b');
  await settle(100);
  expect(started).toBe(1);

  travelTo('/docs/a');
  await settle(100);
  expect(text()).toBe('Aa /docs/a');
  expect(started).toBe(1);

  router.go('/docs/b');
  await settle(100);
  expect(started).toBe(2);
});

it.each([
  ['/docs/b', '/docs/more/d', '1'],
  ['/docs/b', '/docs/a', '-1'],
  ['/docs/b', '/docs/x', '1'],
  ['/docs/x', '/docs/b', '-1']
])(
  'will move the way its pages are ordered - %s to %s',
  async (from, to, way) => {
    router.go(from);
    await settle(100);
    router.go(to);
    await settle(100);
    expect(ways.at(-1)).toBe(way);
  }
);

it('will animate Back to a page left from here, the other way', async () => {
  const navigation = {
    currentEntry: {
      get key() {
        return location.pathname;
      }
    }
  };
  const move = vi.fn((_x: number, y: number) => {
    vi.stubGlobal('scrollY', y);
  });
  const at = (y: number) => {
    vi.stubGlobal('scrollY', y);
    dispatchEvent(new Event('scroll'));
  };

  vi.stubGlobal('navigation', navigation);
  vi.stubGlobal('scrollTo', move);
  vi.stubGlobal('innerHeight', -900);
  at(400);
  router.go('/docs/b');
  await settle(100);
  at(70);
  move.mockClear();

  vi.stubGlobal('scrollY', 400);
  travelTo('/docs/a');
  await settle(100);
  expect(text()).toBe('Aa /docs/a');
  expect(move.mock.calls).toEqual([
    [0, 70],
    [0, 400]
  ]);
  expect(started).toBe(2);
  expect(ways).toEqual(['1', '-1']);
});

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
  /** happy-dom sends one for `pushState`, on the real clock. */
  const told = new Promise((resolve) =>
    addEventListener('hashchange', resolve, { once: true })
  );

  router.go('/docs/a#there');
  await settle();
  await told;
  await settle();
  expect(started).toBe(0);

  still = true;
  router.go('/docs/b');
  await settle();
  expect(text()).toBe('Bb /docs/b');
  expect(started).toBe(0);
});
