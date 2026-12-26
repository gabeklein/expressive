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
const ids = () => prose.toc.map(({ id }) => id);
const moving = () =>
  document.head.firstElementChild?.textContent?.includes('view-transition');

let contents: string[];
let styled: boolean;
let started = 0;
let still = false;
const text = () => document.body.textContent + ' ' + router?.path;

let prose: Prose;
let router: BrowserRouter;
let unmount: () => void;

beforeEach(async () => {
  Object.assign(document, {
    startViewTransition(update: () => Promise<void>) {
      started++;

      const done = settle(5).then(() => {
        log.push('from ' + text());
        contents = ids();
        styled = !!moving();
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

  history.replaceState(null, '', '/docs/a');
  dispatchEvent(new PopStateEvent('popstate'));
  await settle(100);
  expect(text()).toBe('Aa /docs/a');
  expect(started).toBe(1);

  router.go('/docs/b');
  await settle(100);
  expect(started).toBe(2);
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
  router.go('/docs/a#there');
  await settle();
  expect(started).toBe(0);

  still = true;
  router.go('/docs/b');
  await settle();
  expect(text()).toBe('Bb /docs/b');
  expect(started).toBe(0);
});
