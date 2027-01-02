/** @jsxImportSource preact */
import { act, render } from '@testing-library/preact';
import { Component } from '@expressive/mvc';
import type { ComponentChildren } from 'preact';
import { Suspense, useState } from 'preact/compat';
import { renderToString } from 'preact-render-to-string';
import { beforeEach, expect, it } from 'vitest';

import { collect, flushMicrotasks, mockPromise } from '../../test.compat.setup';
import '.';

let gate: Promise<void> | undefined;
let box: Box;

class Box extends Component {
  text = 'foo';

  render() {
    return <b>{this.text}</b>;
  }
}

const Gate = () => {
  if (gate) throw gate;
  return null;
};

const same = <Box is={(x) => void (box = x)} />;

beforeEach(() => {
  gate = undefined;
});

async function suspend(content: (id: number) => ComponentChildren) {
  let set!: (id: number) => void;

  const App = () => {
    const [id, setId] = useState(1);
    set = setId;
    return content(id);
  };

  const { container, unmount } = render(<App />);
  const wait = mockPromise<void>();

  await act(flushMicrotasks);
  gate = wait;
  await act(() => set(2));

  return {
    container,
    unmount,
    show: (id: number) => act(() => set(id)),
    reveal: () => act(async () => {
      gate = undefined;
      wait.resolve();
      await flushMicrotasks();
    })
  };
}

it('will show a Component again once a sibling has loaded', async () => {
  const { container, reveal, unmount } = await suspend((id) => (
    <Suspense fallback="loading">{same}<Gate key={id} /></Suspense>
  ));
  const before = box;

  expect(container.textContent).toBe('loading');
  box.text = 'bar';

  await reveal();
  expect(container.textContent).toBe('bar');

  await act(async () => void (box.text = 'baz'));
  expect(container.textContent).toBe('baz');
  expect(box).toBe(before);

  unmount();
  await flushMicrotasks();
  expect(box.get(null)).toBe(true);
});

it('will destroy a Component whose boundary unmounts while suspended', async () => {
  const { show } = await suspend((id) => id < 3 && (
    <Suspense fallback="loading">{same}<Gate key={id} /></Suspense>
  ));

  expect(box.get(null)).toBe(false);

  await show(3);
  expect(box.get(null)).toBe(true);
});

it('will destroy a Component whose outer boundary unmounts while suspended', async () => {
  const { show } = await suspend((id) => id < 3 && (
    <Suspense fallback="outer"><Suspense fallback="inner">{same}</Suspense><Gate key={id} /></Suspense>
  ));

  expect(box.get(null)).toBe(false);

  await show(3);
  expect(box.get(null)).toBe(true);
});

it('will destroy a Component left out once its boundary shows again', async () => {
  const { container, show, reveal } = await suspend((id) => (
    <Suspense fallback="loading">{id < 3 && same}<Gate key={id} /></Suspense>
  ));

  await show(3);
  await reveal();

  expect(container.textContent).toBe('');
  expect(box.get(null)).toBe(true);
});

it('will destroy a Component rendered on a server once collected', async () => {
  let destroyed = false;

  renderToString(
    <Suspense fallback="loading">
      <Box is={(x) => void x.set(null, () => void (destroyed = true))} />
    </Suspense>
  );

  await collect();
  expect(destroyed).toBe(true);
});
