// @vitest-environment happy-dom

import { Component } from '@expressive/mvc';
import { render } from '@expressive/dom';
import { Route } from '@expressive/dev';
import { BrowserRouter } from '@expressive/router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Compiled, Prose } from '.';

const settle = () => new Promise((resolve) => setTimeout(resolve, 40));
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

afterEach(() => {
  unmount();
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

  history.replaceState(null, '', '/docs/a');
  dispatchEvent(new PopStateEvent('popstate'));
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
