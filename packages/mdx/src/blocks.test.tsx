// @vitest-environment happy-dom

import type { Component } from '@expressive/mvc';
import { render } from '@expressive/dom';
import { Router } from '@expressive/router';
import { expect, it } from 'vitest';

import { Callout, Mdx, Prose, Steps, Tabs, useMDXComponents } from '.';

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

function show(node: Component.Node) {
  const root = document.createElement('div');

  document.body.append(root);

  const unmount = render(node, root);

  return {
    root,
    text: (selector: string) =>
      [...root.querySelectorAll(selector)].map((each) => each.textContent),
    unmount
  };
}

function within(Section: typeof Mdx, Page: () => Component.Node) {
  class Site extends Section {
    protected Layout() {
      return <Page />;
    }
  }

  return show(
    <Router url="/docs">
      <Site to="docs" />
    </Router>
  );
}

it('will show the block of the tab picked, by click or arrow key', async () => {
  const { root, text, unmount } = show(
    <Tabs labels={['npm', 'bun']}>
      {'\n'}
      <p>one</p>
      {'\n'}
      <p>two</p>
    </Tabs>
  );
  const shown = '[role=tabpanel]:not([hidden])';
  const press = async (key: string) => {
    root
      .querySelector('[aria-selected=true]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await settle();
  };

  await settle();
  expect(text(shown)).toEqual(['one']);

  root.querySelectorAll('button')[1].click();
  await settle();
  expect(text(shown)).toEqual(['two']);

  await press('ArrowRight');
  expect(text(shown)).toEqual(['one']);
  await press('ArrowLeft');
  expect(text(shown)).toEqual(['two']);
  expect(document.activeElement!.textContent).toBe('bun');
  await press('a');
  expect(text(shown)).toEqual(['two']);
  unmount();
});

it('will give a page cards, in the app for a path in its section', async () => {
  const { root, text, unmount } = within(Prose, () => {
    const { Card, Cards } = useMDXComponents() as Record<string, any>;

    return (
      <Cards>
        <Card title="Setup" href="/docs/setup" description="Start" />
        <Card title="Repo" href="https://acme.dev">
          Code
        </Card>
      </Cards>
    );
  });

  await settle();
  expect(text('a')).toEqual(['SetupStart', 'RepoCode']);
  expect([...root.querySelectorAll('a')].map((a) => a.target)).toEqual([
    '',
    '_blank'
  ]);
  unmount();
});

it('will name a callout for its type, or its title', async () => {
  const { text, unmount } = show(
    <>
      <Callout>a</Callout>
      <Callout type="tip" title="Try">
        b
      </Callout>
      <Callout type={'info' as 'note'}>c</Callout>
    </>
  );

  await settle();
  expect(text('[role=note]')).toEqual(['Notea', 'Tryb', 'Notec']);
  unmount();
});

it("will show an alert through the section's Callout, and other quotes as they are", async () => {
  const Page = () => {
    const { blockquote: Quote } = useMDXComponents() as Record<string, any>;

    return (
      <>
        <Quote data-callout="tip">a</Quote>
        <Quote>b</Quote>
      </>
    );
  };

  class Own extends Prose {
    Callout = ({ type, children }: any) => (
      <aside>
        {type}: {children}
      </aside>
    );
  }

  class Without extends Prose {
    Callout = undefined as any;
  }

  await settle();

  const plain = within(Prose, Page);
  const own = within(Own as typeof Mdx, Page);
  const without = within(Without as typeof Mdx, Page);
  const bare = within(Mdx, Page);

  await settle();
  expect(plain.text('[role=note]')).toEqual(['Tipa']);
  expect(plain.text('blockquote')).toEqual(['b']);
  expect(own.text('aside')).toEqual(['tip: a']);
  expect(without.text('blockquote')).toEqual(['a', 'b']);
  expect(bare.root.querySelector('[data-callout=tip]')!.textContent).toBe('a');
  [plain, own, without, bare].forEach(({ unmount }) => unmount());
});

it('will number the content under each heading like the first', async () => {
  const { text, root, unmount } = show(
    <Steps>
      intro<h3 id="a">A</h3>
      <p>1</p>
      <h4 id="b">B</h4>
      <h3 id="c">C</h3>
    </Steps>
  );

  await settle();
  expect(text('li')).toEqual(['A1B', 'C']);
  expect(root.textContent).toBe('introA1BC');
  unmount();

  const none = show(
    <Steps>
      <p>text</p>
    </Steps>
  );

  await settle();
  expect(none.root.textContent).toBe('text');
  expect(none.text('li')).toEqual([]);
  none.unmount();
});
