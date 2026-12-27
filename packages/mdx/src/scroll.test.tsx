// @vitest-environment happy-dom

import { Component } from '@expressive/mvc';
import { render } from '@expressive/dom';
import { Route } from '@expressive/dev';
import { BrowserRouter } from '@expressive/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Compiled, Prose } from '.';

/** As the browser does, past the router's own patch of `history`. */
const travelTo = (path: string) => {
  History.prototype.replaceState.call(history, null, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
};

const settle = () => vi.advanceTimersByTimeAsync(40);
const page = (id: string) => () => (
  <Compiled toc={[{ depth: 2, id, title: id }]}>
    <h2 id={id}>{id}</h2>
  </Compiled>
);
const [A, B] = [page('a'), page('b')];
const Bare = () => (
  <Compiled toc={[]}>
    <p>bare</p>
  </Compiled>
);
const Plain = () => <h2 id="plain">plain</h2>;

class Late extends Component {
  loaded = false;
  render() {
    return this.loaded ? <B /> : <p>loading</p>;
  }
}

let late: Late;

const top = vi.fn();
const into = vi.fn(function (this: Element) {
  return this.id;
});

let prose: Prose;
let router: BrowserRouter;
let unmount: () => void;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('scrollTo', top);
  Element.prototype.scrollIntoView = into as any;
  history.replaceState(null, '', '/docs/a/');
  document.body.innerHTML = '<div></div>';
  router = BrowserRouter.new();
  unmount = render(
    <BrowserRouter is={(is: BrowserRouter) => void (router = is)}>
      <Prose to="docs" is={(is: Prose) => void (prose = is)}>
        <Route to="a" as={A} />
        <Route to="b" as={B} />
        <Route to="bare" as={Bare} />
        <Route to="plain" as={Plain} />
        <Route to="late" as={() => <Late is={(is) => void (late = is)} />} />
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
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('will leave the first page to the browser, and open the next at its top', async () => {
  expect(top).not.toHaveBeenCalled();

  router.go('/docs/b');
  await settle();
  expect(top).toHaveBeenCalledWith(0, 0);
});

it('will open a page at its hash, and follow one on the same page', async () => {
  router.go('/docs/b#b');
  await settle();
  expect(into).toHaveReturnedWith('b');
  top.mockClear();

  router.go('/docs/b#missing');
  await settle();
  expect(top).toHaveBeenCalledTimes(1);
});

it('will leave Back to the browser', async () => {
  router.go('/docs/b');
  await settle();
  top.mockClear();

  travelTo('/docs/a');
  await settle();
  expect(document.querySelector('h2')!.id).toBe('a');
  expect(top).not.toHaveBeenCalled();
});

it('will scroll once for a page without contents, a plain one too', async () => {
  router.go('/docs/bare');
  await settle();
  expect(top).toHaveBeenCalledTimes(1);

  prose.toc = [];
  await settle();
  expect(top).toHaveBeenCalledTimes(1);

  router.go('/docs/plain');
  await settle();
  expect(top).toHaveBeenCalledTimes(2);

  router.go('/docs/plain#plain');
  await settle();
  expect(into).toHaveReturnedWith('plain');
});

it('will wait for a page still loading to reach its hash', async () => {
  router.go('/docs/late#b');
  await settle();
  expect(into).not.toHaveBeenCalled();
  expect(top).toHaveBeenCalledTimes(1);

  prose.toc = [];
  await settle();
  expect(top).toHaveBeenCalledTimes(1);

  late.loaded = true;
  await settle();
  expect(into).toHaveReturnedWith('b');
  expect(top).toHaveBeenCalledTimes(1);
});

describe('with the Navigation API', () => {
  const travel = async (key: string, path: string, y: number) => {
    navigation.currentEntry.key = key;
    travelTo(path);
    move(y);
    await settle();
  };
  const move = (y: number) => {
    vi.stubGlobal('scrollY', y);
    dispatchEvent(new Event('scroll'));
  };
  const navigation = { currentEntry: { key: '1' } };

  beforeEach(async () => {
    navigation.currentEntry.key = '1';
    vi.stubGlobal('navigation', navigation);
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(
      9000
    );
    top.mockImplementation((_x: number, y: number) => {
      if (y != scrollY) move(y);
    });
    move(500);
    router.go('/docs/b');
    navigation.currentEntry.key = '2';
    await settle();
    expect(scrollY).toBe(0);
    move(70);
    top.mockClear();
  });

  afterEach(() => {
    top.mockReset();
    vi.restoreAllMocks();
  });

  it('will keep the page shown where it is on Back, then return to where the last was left', async () => {
    await travel('1', '/docs/a', 500);
    expect(document.querySelector('h2')!.id).toBe('a');
    expect(top.mock.calls).toEqual([
      [0, 70],
      [0, 500]
    ]);

    top.mockClear();
    await travel('2', '/docs/b', 70);
    expect(top.mock.calls).toEqual([
      [0, 500],
      [0, 70]
    ]);
  });

  it('will return to where a page was left though it moves as it is placed', async () => {
    let placed = false;

    top.mockImplementation((_x: number, y: number) => {
      move(y == 500 && !placed ? 541 : y);
      placed ||= y == 500;
    });
    await travel('1', '/docs/a', 500);
    expect(scrollY).toBe(500);
  });

  it('will remember how far a reader went while the next page loads', async () => {
    router.navigating = true;
    await settle();
    move(200);
    router.navigating = false;
    await settle();
    await travel('1', '/docs/a', 500);
    top.mockClear();
    await travel('2', '/docs/b', 200);
    expect(top).toHaveBeenLastCalledWith(0, 200);
  });

  it('will keep the page shown where it is in a frame before the browser tells of its scroll', async () => {
    let frame!: () => void;

    vi.stubGlobal('requestAnimationFrame', (run: () => void) => (frame = run));
    navigation.currentEntry.key = '1';
    travelTo('/docs/a');
    vi.stubGlobal('scrollY', 500);
    frame();
    expect(top.mock.calls).toEqual([[0, 70]]);
  });

  it('will let a reader scroll while the page returned to loads', async () => {
    await travel('1', '/docs/a', 90);
    expect(top.mock.calls).toEqual([[0, 500]]);
  });

  it('will leave the browser to return to a page not left from here, or outside the section', async () => {
    await travel('9', '/docs/a', 300);
    await travel('1', '/elsewhere', 20);
    expect(top).not.toHaveBeenCalled();
  });
});
