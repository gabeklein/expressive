/** @jsxImportSource @expressive/react */
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Component } from '@expressive/mvc';
import * as hot from '@expressive/mvc/hot';
import { act } from '@testing-library/react';
import { Children, Component as ReactComponent, Fragment, StrictMode, createContext, createElement, Suspense, cloneElement, forwardRef, lazy, memo, use, useId, useMemo, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { hydrateRoot } from 'react-dom/client';
import { renderToReadableStream, renderToString } from 'react-dom/server';
import { jsx as reactJsx } from 'react/jsx-runtime';
import * as Refresh from 'react-refresh/runtime';
import { Portal as NeutralPortal } from '@expressive/jsx';
import { jsx as neutral, jsxs as neutrals, typeOf } from '@expressive/jsx/jsx-runtime';
import { Css, style } from '.';
import { wrap } from './style';
import { hosted, jsxDEV } from './jsx-dev-runtime';

let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  error = vi.spyOn(console, 'error');
});

afterEach(() => {
  expect(error).not.toHaveBeenCalled();
  error.mockRestore();
});

function sheet() {
  return [...document.querySelectorAll('style')].map((element) =>
    element.sheet ? [...element.sheet.cssRules].map((rule) => rule.cssText).join('\n') : element.textContent
  ).join('\n');
}

describe('style engine on react', () => {
  it('will say why where the page blocks a stylesheet, leaving one element', () => {
    function Blocked() {
      return <i _tone />;
    }

    style(Blocked, { _tone: { color: 'red' } });
    error.mockImplementation(() => {});
    document.querySelector('style[data-expressive="react"]')?.remove();

    const blocked = vi.spyOn(HTMLStyleElement.prototype, 'sheet', 'get').mockReturnValue(null as any);

    try {
      for (let i = 0; i < 2; i++)
        expect(() => render(<Blocked />)).toThrow('Content-Security-Policy');
    } finally {
      blocked.mockRestore();
      error.mockClear();
    }

    expect(document.querySelectorAll('style[data-expressive="react"]')).toHaveLength(1);
  });

  it('will emit rules and base declarations for a class component', () => {
    class Styled extends Component {
      active = true;

      render() {
        return <div _active={this.active}>styled</div>;
      }
    }

    style(Styled, {
      _active: { fontWeight: 700 },
      _div: { padding: '4px' },
      color: 'blue'
    });

    const { container } = render(<Styled />);
    const node = container.querySelector('div')!;

    expect(node.className.split(' ')).toEqual(['Styled_div', 'Styled_active', 'Styled']);
    expect(node.hasAttribute('_active')).toBe(false);
    expect(getComputedStyle(node).fontWeight).toBe('700');
    expect(getComputedStyle(node).color).toBe('blue');
  });

  it('will toggle a rule on re-render', async () => {
    class Toggle extends Component {
      active = true;

      render() {
        return <span _active={this.active} />;
      }
    }

    style(Toggle, { _active: { color: 'red' } });

    let instance!: Toggle;
    const { container } = render(<Toggle is={(self) => { instance = self; }} />);
    const node = container.querySelector('span')!;

    expect(node.className).toBe('Toggle_active');

    await vi.waitFor(async () => {
      instance.active = false;
      await Promise.resolve();
      expect(node.hasAttribute('class')).toBe(false);
    });
  });

  it('will emit conditions as rules', () => {
    function Link() {
      return <a _link>go</a>;
    }

    style(Link, {
      _link: {
        color: 'blue',
        ':hover': { color: 'red' },
        '@media (min-width: 600px)': { fontSize: '20px' }
      }
    });

    const { container } = render(<Link />);
    const node = container.querySelector('a')!;
    const css = sheet();

    expect(node.className).toContain('Link_link');
    expect(css).toMatch(/\.Link_link[^{]*:hover[^{]*\{[^}]*color: red/);
    expect(css).toMatch(/@media \(min-width: 600px\)/);
  });

  it('will resolve macros of a pack', () => {
    const css = Css.use();

    function Box() {
      return <div _box />;
    }

    css(Box, { _box: { padding: 8, size: 40 } });

    const node = render(<Box />).container.querySelector('div')!;

    expect(getComputedStyle(node).paddingTop).toBe('8px');
    expect(getComputedStyle(node).width).toBe('40px');
  });

  it('will let caller rules reach a child function root', () => {
    function Button() {
      return <button style={{ letterSpacing: 1 }}>go</button>;
    }

    style(Button, { color: 'blue', letterSpacing: '2px' });

    function Toolbar() {
      return <nav><Button _accent /></nav>;
    }

    style(Toolbar, { _accent: { color: 'red', letterSpacing: '3px' } });

    const button = render(<Toolbar />).container.querySelector('button')!;

    expect(button.className).toBe('Toolbar_accent-d1 Button');
    expect(getComputedStyle(button).color).toBe('red');
    expect(getComputedStyle(button).letterSpacing).toBe('1px');
  });

  it('will style an element keyed after a spread', () => {
    function Item(props: { label: string }) {
      return <li>{props.label}</li>;
    }

    style(Item, { color: 'blue' });

    function List() {
      const items = [{ id: 1, label: 'one' }];

      return <ul>{items.map(item => <Item {...item} key={item.id} _first />)}</ul>;
    }

    style(List, { _first: { fontWeight: 700 } });

    const item = render(<List />).container.querySelector('li')!;

    expect(item.className).toBe('List_first-d1 Item');
    expect(getComputedStyle(item).fontWeight).toBe('700');
  });

  it('will forward style through component roots', () => {
    const Leaf = (_props: any) => <div className="leaf" style={['local', { color: 'blue' }]} />;
    const Middle = (_props: any) => <Leaf style={['inner', { color: 'green', height: 4 }]} />;

    class View extends Component {
      render() {
        return <Middle style={['call', { color: 'red', width: 3 }]} />;
      }
    }

    const node = render(<View />).container.querySelector('div')!;

    expect(node.className).toBe('leaf local inner call');
    expect(node.style.color).toBe('red');
    expect(node.style.height).toBe('4px');
    expect(node.style.width).toBe('3px');
  });

  it('will keep the author of elements a function child creates', () => {
    const item = (label: string) => <p _note>{label}</p>;

    function Each({ children }: { children: (label: string) => ReactNode }) {
      return <ul _list>{children('one')}</ul>;
    }

    style(Each, { _list: { margin: 0 }, _note: { color: 'red' } });

    function Wrap(props: { children: (label: string) => ReactNode }) {
      return <Each {...props} />;
    }

    class Page extends Component {
      render() {
        return <Wrap>{item}</Wrap>;
      }
    }

    style(Page, { _note: { color: 'green' } });

    const { container, rerender } = render(<Page />);

    expect(container.querySelector('ul')!.className).toBe('Each_list');
    expect(container.querySelector('p')!.className).toBe('Page_note');

    rerender(<Page />);

    expect(container.querySelector('p')!.className).toBe('Page_note');
  });

  it('will keep the author\'s rules on children passed in', () => {
    class Card extends Component {
      render() {
        return <section _card>{this.props.children}</section>;
      }
    }

    style(Card, { _card: { padding: '4px' } });

    class Page extends Component {
      render() {
        return <Card><p _note>hello</p></Card>;
      }
    }

    style(Page, { _note: { color: 'green' } });

    const { container } = render(<Page />);

    expect(container.querySelector('section')!.className).toContain('Card_card');
    expect(container.querySelector('p')!.className).toBe('Page_note');
  });

  it('will style a subcomponent by key', () => {
    class Panel extends Component {
      Title() {
        return <h1>title</h1>;
      }

      render() {
        return <div><this.Title /></div>;
      }
    }

    style(Panel, { _Title: { color: 'purple' } });

    const node = render(<Panel />).container.querySelector('h1')!;

    expect(getComputedStyle(node).color).toBe('purple');
  });

  it('will define and read variables', () => {
    class Theme extends Css {
      $ink = 'crimson';
    }

    const css = Theme.use();

    function Callout() {
      return <p>note</p>;
    }

    css(Callout, ($) => ({ color: $.ink }));

    const node = render(<Callout />).container.querySelector('p')!;

    expect(node.className).toBe('Callout');
    expect(sheet()).toContain('--ink: crimson');
    expect(sheet()).toContain('var(--ink)');
  });
});

describe('probes', () => {
  it('will carry a descendant scope across a component boundary', () => {
    class Card extends Component {
      render() {
        return <div>{this.props.children}</div>;
      }
    }

    class Page extends Component {
      render() {
        return <ul _list><Card><li _item>x</li></Card></ul>;
      }
    }

    style(Page, { _list: { _item: { color: 'red' } } });

    const li = render(<Page />).container.querySelector('li')!;
    expect(getComputedStyle(li).color).toBe('red');
  });

  it('will keep author for an element memoized across renders', async () => {
    class Card extends Component {
      render() {
        return <div>{this.props.children}</div>;
      }
    }

    function Page({ tick }: { tick: number }) {
      const note = useMemo(() => <p _note>{'note'}</p>, []);
      return <Card key="c">{note}{tick}</Card>;
    }

    style(Page, { _note: { color: 'green' } });

    const view = render(<Page tick={0} />);
    view.rerender(<Page tick={1} />);

    expect(view.container.querySelector('p')!.className).toBe('Page_note');
  });

  it('will keep author through Children.map', () => {
    function Stack({ children }: { children?: ReactNode }) {
      return <div>{Children.map(children, (child) => <section>{child}</section>)}</div>;
    }

    function Page() {
      return <Stack><p _note>a</p><p _note>b</p></Stack>;
    }

    style(Page, { _note: { color: 'green' } });

    const nodes = render(<Page />).container.querySelectorAll('p');
    expect([...nodes].map((node) => node.className)).toEqual(['Page_note', 'Page_note']);
  });

  it('will keep author through cloneElement', () => {
    function Decorate({ children }: { children: ReactElement }) {
      return cloneElement(children, { title: 'decorated' } as any);
    }

    function Page() {
      return <Decorate><p _note>a</p></Decorate>;
    }

    style(Page, { _note: { color: 'green' } });

    const node = render(<Page />).container.querySelector('p')!;
    expect(node.title).toBe('decorated');
    expect(node.className).toBe('Page_note');
  });

  it('will resolve a render prop against the component calling it, as dom does', () => {
    function List({ item }: { item: (index: number) => ReactNode }) {
      return <ul>{[0, 1].map((index) => <Fragment key={index}>{item(index)}</Fragment>)}</ul>;
    }

    style(List, { _row: { color: 'blue' } });

    function Page() {
      return <List item={(index) => <li _row>{index}</li>} />;
    }

    style(Page, { _row: { color: 'green' } });

    const node = render(<Page />).container.querySelector('li')!;
    expect(node.className).toBe('List_row');
  });

  it('will resolve elements in a portal', () => {
    const target = document.body.appendChild(document.createElement('aside'));

    function Page() {
      return <div>{createPortal(<p _note>portal</p>, target)}</div>;
    }

    style(Page, { _note: { color: 'green' } });

    render(<Page />);
    const node = target.querySelector('p')!;
    expect(node.className).toBe('Page_note');
    expect(node.hasAttribute('_note')).toBe(false);
  });

  it('will host a memo component', () => {
    const Badge = memo(function Badge() {
      return <span _dot>b</span>;
    });

    style(Badge, { _dot: { color: 'red' } });

    function Page() {
      return <Badge _accent />;
    }

    style(Page, { _accent: { fontWeight: 700 } });

    const node = render(<Page />).container.querySelector('span')!;
    expect(node.className).toMatch(/_dot\b/);
    expect(node.className).toContain('Page_accent');
    expect(getComputedStyle(node).color).toBe('red');
  });

  it('will host a forwardRef component', () => {
    const Field = forwardRef<HTMLInputElement>(function Field(_props, ref) {
      return <input ref={ref} _field />;
    });

    style(Field, { _field: { color: 'red' } });

    const node = render(<Field />).container.querySelector('input')!;
    expect(node.className).toMatch(/_field\b/);
    expect(getComputedStyle(node).color).toBe('red');
  });

  it('will host a lazy component', async () => {
    function Lazy() {
      return <span _lazy>lazy</span>;
    }

    style(Lazy, { _lazy: { color: 'red' } });

    const Loaded = lazy(async () => ({ default: Lazy }));

    const view = render(<Suspense fallback={null}><Loaded /></Suspense>);
    await act(async () => {});
    expect(view.container.querySelector('span')!.className).toBe('Lazy_lazy');
  });

  it('will render a lazy component already loaded without suspending', async () => {
    function Lazy() {
      return <span>lazy</span>;
    }

    style(Lazy, { color: 'red' });

    const Loaded = lazy(async () => ({ default: Lazy }));
    const first = render(reactJsx(Suspense, { fallback: null, children: reactJsx(Loaded, {}) }));

    await act(async () => {});
    first.unmount();

    const { container } = render(<Suspense fallback={<i>wait</i>}><main><Loaded /></main></Suspense>);

    expect(container.querySelector('span')!.className).toBe('Lazy');
    expect(container.querySelector('i')).toBeNull();
  });

  it('will walk children given as an iterable', () => {
    function List() {
      return <ul>{new Set([<li key="a" _x>a</li>])}</ul>;
    }

    style(List, { _x: { color: 'red' } });

    const item = render(<List />).container.querySelector('li')!;

    expect(item.className).toBe('List_x');
    expect(item.hasAttribute('_x')).toBe(false);
  });

  it('will leave an invalid element type for React to report', () => {
    const Missing = undefined as unknown as () => null;

    function Page() {
      return <main><Missing /></main>;
    }

    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => render(<Page />)).toThrow(/Element type is invalid/);
    quiet.mockRestore();
  });

  it('will resolve a Suspense fallback', () => {
    const never = new Promise(() => {});

    function Hang(): ReactNode {
      throw never;
    }

    function Page() {
      return <Suspense fallback={<p _wait>wait</p>}><Hang /></Suspense>;
    }

    style(Page, { _wait: { color: 'gray' } });

    const node = render(<Page />).container.querySelector('p')!;
    expect(node.className).toBe('Page_wait');
  });

  it('will resolve under StrictMode', () => {
    function Page() {
      return <p _note>x</p>;
    }

    style(Page, { _note: { color: 'green' } });

    const node = render(<StrictMode><Page /></StrictMode>).container.querySelector('p')!;
    expect(node.className).toBe('Page_note');
  });

  it('will style content that resolves after suspending', async () => {
    let resolve!: () => void;
    const ready = new Promise<void>((done) => (resolve = done));
    let done = false;
    ready.then(() => (done = true));

    function Slow() {
      if (!done) throw ready;
      return <p _note>ready</p>;
    }

    style(Slow, { _note: { color: 'green' } });

    const view = render(<Suspense fallback={null}><Slow /></Suspense>);
    await act(async () => resolve());
    expect(view.container.querySelector('p')!.className).toBe('Slow_note');
  });

  it('will carry a class style map through hot.accept', async () => {
    const version = (color: string) => {
      class Swatch extends Component {
        render() {
          return <div>swatch</div>;
        }
      }

      style(Swatch, { color });
      return Swatch;
    };

    const Swatch = version('red');
    hot.accept('react-style', { Swatch });

    const node = render(<Swatch />).container.querySelector('div')!;
    expect(getComputedStyle(node).color).toBe('red');

    await act(async () => void hot.accept('react-style', { Swatch: version('blue') }));
    expect(getComputedStyle(node).color).toBe('blue');
  });

  it('will fast refresh a function component and keep its state', async () => {
    const version = (label: string, color: string) => {
      function Counter() {
        const [count] = useState(() => Math.random());
        return <p _count data-count={count}>{label}</p>;
      }

      style(Counter, { _count: { color } });
      return Counter;
    };

    const Before = version('before', 'red');
    Refresh.register(Before, 'Counter');
    Refresh.register(wrap(Before), 'Counter%styled');

    function Page() {
      return <section><Before /></section>;
    }

    const view = render(<Page />);
    const first = view.container.querySelector('p')!.dataset.count;

    const After = version('after', 'blue');
    Refresh.register(After, 'Counter');
    Refresh.register(wrap(After), 'Counter%styled');
    await act(async () => void Refresh.performReactRefresh());

    const node = view.container.querySelector('p')!;
    expect(node.textContent).toBe('after');
    expect(node.dataset.count).toBe(first);
    expect(getComputedStyle(node).color).toBe('blue');
  });
});

function onServer<T>(fn: () => T): T {
  const saved = (globalThis as any).window;
  delete (globalThis as any).window;
  try {
    return fn();
  } finally {
    (globalThis as any).window = saved;
  }
}

async function onServerAsync<T>(fn: () => Promise<T>): Promise<T> {
  const saved = (globalThis as any).window;
  delete (globalThis as any).window;
  try {
    return await fn();
  } finally {
    (globalThis as any).window = saved;
  }
}

describe('ssr probes', () => {
  it('will emit precedence styles with renderToString', () => {
    class Note extends Component {
      render() {
        return <p _note>note</p>;
      }
    }

    style(Note, { _note: { color: 'green', ':hover': { color: 'red' } } });

    const html = onServer(() => renderToString(<div><Note /><Note /></div>));

    expect(html).toContain('class="Note_note Note_note-hover"');
    expect(html).toContain('ex-Note_note');
  });

  it('will hoist styles into head when streaming a document', async () => {
    function Card() {
      return <section _card>card</section>;
    }

    style(Card, { _card: { padding: '4px' } });

    const html = await onServerAsync(async () => {
      const stream = await renderToReadableStream(
        <html><head><title>t</title></head><body><Card /></body></html>
      );
      await stream.allReady;
      return new Response(stream).text();
    });

    const head = html.slice(0, html.indexOf('</head>'));
    expect(head).toContain('Card_card');
    expect(html).toContain('class="Card_card"');
  });

  it('will keep caller rules after callee bases across style tags', () => {
    function IconButton() {
      return <button>i</button>;
    }

    function TextButton() {
      return <button>t</button>;
    }

    style(IconButton, { color: 'blue' });
    style(TextButton, { color: 'blue' });

    function Bar() {
      return <nav><IconButton _accent /><TextButton _accent /></nav>;
    }

    style(Bar, { _accent: { color: 'red' } });

    const html = onServer(() => renderToString(<Bar />));
    const order = [...html.matchAll(/data-href="([^"]+)"/g)].flatMap((match) => match[1].split(' ')).map((href) => href.slice(3));

    expect(order.indexOf('Bar_accent-d1')).toBeGreaterThan(order.indexOf('TextButton'));
    expect(order.indexOf('Bar_accent-d1')).toBeGreaterThan(order.indexOf('IconButton'));
  });

  it('will hydrate without mismatch', async () => {
    class Hydrated extends Component {
      render() {
        return <main _shell><p _note>hi</p></main>;
      }
    }

    style(Hydrated, { _shell: { padding: '2px' }, _note: { color: 'green' } });

    const html = onServer(() => renderToString(<Hydrated />));
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = html;

    await act(async () => void hydrateRoot(container, <Hydrated />));

    expect(container.querySelector('p')!.className).toBe('Hydrated_note');
    expect(getComputedStyle(container.querySelector('p')!).color).toBe('green');
  });

  it('will server render pack variables and macros', () => {
    class Brand extends Css {
      $tone = 'teal';
    }

    const css = Brand.use();

    function Tile() {
      return <div _tile>t</div>;
    }

    css(Tile, ($) => ({ _tile: { color: $.tone, padding: 8, size: 10 } }));

    const html = onServer(() => renderToString(<Tile />));

    expect(html).toContain('--tone: teal');
    expect(html).toMatch(/padding: 8px/);
  });

  it('will stream styles for a late Suspense boundary', async () => {
    let resolve!: (value: string) => void;
    const data = new Promise<string>((done) => (resolve = done));

    function Late() {
      return <em _late>{use(data)}</em>;
    }

    style(Late, { _late: { color: 'purple' } });

    const html = await onServerAsync(async () => {
      const stream = await renderToReadableStream(
        <html><head /><body><Suspense fallback={<i>…</i>}><Late /></Suspense></body></html>
      );
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      let text = decoder.decode((await reader.read()).value);
      expect(text).not.toContain('Late_late');
      resolve('done');
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) text += decoder.decode(chunk.value);
      return text;
    });

    expect(html).toContain('Late_late');
    expect(html).toContain('color: purple');
  });
});

describe('hmr probes', () => {
  it('will remount when hooks change across a refresh', async () => {
    function Before() {
      const [value] = useState('a');
      return <p _value>{value}</p>;
    }

    function After() {
      const [value] = useState('a');
      const upper = useMemo(() => value.toUpperCase(), [value]);
      return <p _value>{upper}</p>;
    }

    style(Before, { _value: { color: 'red' } });
    style(After, { _value: { color: 'blue' } });

    Refresh.register(Before, 'Hooks');
    Refresh.setSignature(Before, 'useState{a}');
    Refresh.register(wrap(Before), 'Hooks%styled');
    Refresh.setSignature(wrap(Before), 'useState{a}');

    const view = render(<section><Before /></section>);

    Refresh.register(After, 'Hooks');
    Refresh.setSignature(After, 'useState{a} useMemo{upper}');
    Refresh.register(wrap(After), 'Hooks%styled');
    Refresh.setSignature(wrap(After), 'useState{a} useMemo{upper}');
    await act(async () => void Refresh.performReactRefresh());

    expect(view.container.textContent).toBe('A');
  });
});

describe('client sheet placement', () => {
  it('will follow server style groups a container render left in the body', async () => {
    class Lamp extends Component {
      on = false;

      render() {
        return <p _on={this.on} onClick={() => (this.on = true)}>lamp</p>;
      }
    }

    style(Lamp, { color: 'gray', _on: { color: 'green' } });

    document.querySelector('style[data-expressive="react"]')?.remove();

    const html = onServer(() => renderToString(<Lamp />));
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = html;

    await act(async () => void hydrateRoot(container, <Lamp />));
    await act(async () => container.querySelector('p')!.click());

    const sheet = document.querySelector('style[data-expressive="react"]')!;
    const groups = [...container.querySelectorAll('style[data-precedence]')];

    expect(container.querySelector('p')!.className).toBe('Lamp_on Lamp');
    expect(groups.length).toBeGreaterThan(0);
    expect(sheet.parentNode).toBe(document.body);
    expect(groups.every((group) => group.compareDocumentPosition(sheet) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });
});

describe('hosted', () => {
  it('will name the wrapper a component renders through', () => {
    function Badge() {
      return null;
    }

    expect(hosted(Badge)).toBe(wrap(Badge));
    expect(hosted(memo(Badge))).toBeDefined();
    expect(hosted('div')).toBeUndefined();
    expect(hosted(null)).toBeUndefined();
    expect(hosted(class extends Component {})).toBeUndefined();
  });
});

describe('third-party handoff', () => {
  function Leaf(props: Record<string, unknown>) {
    return createElement('div', props);
  }

  function Library(props: Record<string, unknown>) {
    return createElement('section', null, createElement(Leaf, props), createElement(Leaf, { id: 'untouched' }));
  }

  it('will hand resolved rules to a component it does not host', () => {
    function Page() {
      return <Library id="forwarded" _accent />;
    }

    style(Page, { _accent: { color: 'red' } });

    const { container } = render(<Page />);
    const node = container.querySelector('#forwarded')!;

    expect(node.className).toMatch(/^Page_accent-d1/);
    expect(node.hasAttribute('_accent')).toBe(false);
    expect(getComputedStyle(node).color).toBe('red');
    expect(container.querySelector('#untouched')!.hasAttribute('class')).toBe(false);
  });

  it('will keep inline declarations and an existing className', () => {
    function Page() {
      return <><Library id="merged" className="external" style={{ margin: 2 }} _accent /><Library id="inline" style={{ margin: 3 }} /></>;
    }

    style(Page, { _accent: { color: 'red' } });

    const node = render(<Page />).container.querySelector('#merged') as HTMLElement;

    expect(node.className).toMatch(/^Page_accent\S* external$|^external Page_accent/);
    expect(node.style.margin).toBe('2px');
    expect(document.querySelector('#inline')!.hasAttribute('class')).toBe(false);
    expect((document.querySelector('#inline') as HTMLElement).style.margin).toBe('3px');
  });

  it('will style what a library component renders from function children', () => {
    function Toggle(props: { children: (on: boolean) => ReactNode }) {
      return props.children(true);
    }

    function Page() {
      return <main>{reactJsx(Toggle, { children: (on: boolean) => <span _x>{String(on)}</span> })}</main>;
    }

    style(Page, { _x: { color: 'red' } });

    expect(render(<Page />).container.querySelector('span')!.className).toBe('Page_x');
  });

  it('will style children passed through a slot', () => {
    const Slot = forwardRef<HTMLElement, { children: ReactElement<any>; className?: string }>(({ children, ...props }, ref) =>
      cloneElement(Children.only(children), {
        ...props,
        ref,
        className: [props.className, children.props.className].filter(Boolean).join(' ')
      })
    );

    function Trigger({ children, ...props }: { children: ReactNode }) {
      return createElement(Slot, props as any, children);
    }

    function Spread(props: { children: ReactNode }) {
      return reactJsx(Slot, { ...props } as any);
    }

    function Page() {
      return (
        <div>
          <Trigger _accent><a href="#" _link>open</a></Trigger>
          <Spread _accent><b _link>spread</b></Spread>
        </div>
      );
    }

    style(Page, { _accent: { fontWeight: 700 }, _link: { color: 'blue' } });

    const { container } = render(<Page />);

    for (const node of [container.querySelector('a')!, container.querySelector('b')!]) {
      expect(node.className).toMatch(/Page_accent/);
      expect(node.className).toMatch(/Page_link/);
      expect(node.hasAttribute('_link')).toBe(false);
    }
  });

  it('will emit handed-off rules on the server', () => {
    function Page() {
      return <Library id="served" _accent />;
    }

    style(Page, { _accent: { color: 'teal' } });

    const html = onServer(() => renderToString(<Page />));

    expect(html).toMatch(/id="served" class="Page_accent[^"]*"/);
    expect(html).toMatch(/\.Page_accent[^{]*\{color: teal;\}/);
  });
});

describe('elements a library clones', () => {
  /** As Radix `Dialog.Portal` does - each child merged with the props of a slot. */
  const Slot = ({ children }: { children: ReactElement<any> }) =>
    cloneElement(children, { style: { top: 1, ...children.props.style } });

  const Slotted = ({ children }: { children: ReactNode }) => reactJsx(Slot, { children } as any);

  const Content = forwardRef<HTMLElement, any>((props, ref) => reactJsx('section', { ...props, ref }));

  it('will keep rules on a component', () => {
    const Page = ({ wide }: { wide?: boolean }) => (
      <Slotted>
        <Content _panel style={wide && { width: 5 }} />
      </Slotted>
    );

    style(Page, { _panel: { color: 'red' } });

    const { container, rerender } = render(<Page />);
    const node = container.querySelector('section')!;

    expect(getComputedStyle(node).color).toBe('red');
    expect(node.getAttribute('style')).toBe('top: 1px;');

    rerender(<Page wide />);

    expect(getComputedStyle(node).color).toBe('red');
    expect(node.getAttribute('style')).toBe('top: 1px; width: 5px;');
  });

  it('will keep a style function', () => {
    const Link = ({ style }: { style?: any }) => {
      const compute = [style].flat().find((part) => typeof part == 'function');

      return <a style={[style, compute?.({ active: true })]}>link</a>;
    };

    const Page = () => (
      <Slotted>
        <Link _link style={({ active }: { active: boolean }) => ({ width: active ? 5 : 1 })} />
      </Slotted>
    );

    style(Page, { _link: { color: 'red' } });

    const html = onServer(() => renderToString(<Page />));
    const node = render(<Page />).container.querySelector('a')!;

    expect(getComputedStyle(node).color).toBe('red');
    expect(node.getAttribute('style')).toBe('top: 1px; width: 5px;');
    expect(html).toContain('style="top:1px;width:5px"');
  });

  it('will pass a styled component the same props as it renders itself again', () => {
    const seen = new Set<object>();
    let update!: (count: number) => void;

    const Box = (props: { style?: any }) => {
      update = useState(0)[1];
      seen.add(props);
      return <div />;
    };

    const Page = () => <Box _box />;

    style(Page, { _box: { color: 'red' } });
    render(<Page />);
    act(() => update(1));

    expect(seen.size).toBe(1);
  });
});

describe('review fixes', () => {
  it('will hydrate useId under a component with style tags', async () => {
    function Field() {
      const id = useId();
      return <label htmlFor={id} _field>field</label>;
    }

    class Form extends Component {
      render() {
        return <form _form><Field /><Field /></form>;
      }
    }

    style(Form, { _form: { padding: '1px' } });
    style(Field, { _field: { color: 'red' } });

    const html = onServer(() => renderToString(<Form />));
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = html;
    const server = [...container.querySelectorAll('label')].map((node) => node.htmlFor);

    await act(async () => void hydrateRoot(container, <Form />));

    expect([...container.querySelectorAll('label')].map((node) => node.htmlFor)).toEqual(server);
  });

  it('will keep a caller rule through forwardRef given a ref', () => {
    const Box = forwardRef<HTMLDivElement, { children?: ReactNode }>(function Box({ children }, ref) {
      return <div ref={ref}>{children}</div>;
    });

    function Parent() {
      const ref = useRef<HTMLDivElement>(null);
      return <Box ref={ref} _box><span _title>t</span></Box>;
    }

    style(Parent, { _box: { _title: { color: 'red' } } });

    const node = render(<Parent />).container.querySelector('span')!;
    expect(getComputedStyle(node).color).toBe('red');
  });

  it('will apply a rule once when a Component forwards props.style', () => {
    class Panel extends Component {
      render(props = {} as { style?: unknown }) {
        return <section><div style={props.style as any}>x</div></section>;
      }
    }

    function App() {
      return <Panel _hot />;
    }

    style(App, { _hot: { color: 'red' } });

    const { container } = render(<App />);

    expect(container.querySelector('section')!.hasAttribute('class')).toBe(false);
    expect(container.querySelector('div')!.className).toMatch(/^App_hot/);
  });

  it('will walk Fragment children without adding a fallback', () => {
    function List() {
      return <Fragment><span _item>a</span></Fragment>;
    }

    style(List, { _item: { color: 'red' } });

    expect(render(<List />).container.querySelector('span')!.className).toBe('List_item');
  });

  it('will compose a library\'s function className and style', () => {
    const received = vi.fn();

    function Link(props: Record<string, any>) {
      received(props.className({ active: true }), props.style({ active: true }));
      return null;
    }

    function Lib(props: Record<string, unknown>) {
      return createElement(Link, props);
    }

    function Nav() {
      return <Lib _accent className={({ active }: any) => active ? 'on' : ''} style={() => ({ margin: 1 })} />;
    }

    style(Nav, { _accent: { color: 'red' } });
    render(<Nav />);

    const [className, inline] = received.mock.calls[0];
    expect(className).toMatch(/^on Nav_accent/);
    expect(inline).toEqual({ margin: 1 });
  });
});

describe('element types', () => {
  it('will reuse hosted types and walk through a context element', () => {
    const Badge = memo(function Badge() {
      return <span _dot>b</span>;
    });

    const Field = memo(forwardRef<HTMLElement>(function Field(_props, ref) {
      return <i ref={ref} _dot>f</i>;
    }));

    const Pill = memo(memo(function Pill() {
      return <b _dot>p</b>;
    }));

    const Theme = createContext(0);

    style(Badge, { _dot: { color: 'red' } });
    style(Field, { _dot: { color: 'blue' } });

    function Page() {
      const Hosted = (<Badge />).type as typeof Badge;
      return <Theme value={1}><Badge /><Hosted /><Field /><Pill /></Theme>;
    }

    const { container } = render(<Page />);

    expect([...container.querySelectorAll('span')].map((node) => getComputedStyle(node).color)).toEqual(['red', 'red']);
    expect(getComputedStyle(container.querySelector('i')!).color).toBe('blue');
    expect(container.querySelector('b')!.hasAttribute('_dot')).toBe(false);
  });

  it('will reject a hosted lazy whose loader fails', async () => {
    class Catch extends ReactComponent<{ children: ReactNode }, { failed?: boolean }> {
      state: { failed?: boolean } = {};
      static getDerivedStateFromError() {
        return { failed: true };
      }
      render() {
        return this.state.failed ? <p>failed</p> : this.props.children;
      }
    }

    const Broken = lazy(() => Promise.reject(new Error('nope')));
    const Settled = lazy(() => Promise.reject(new Error('nope')));
    const plain = render(createElement(Catch, null, createElement(Suspense, { fallback: null }, createElement(Settled))));

    await act(async () => {});

    const view = render(<Catch><Suspense fallback={null}><Broken /><Settled /></Suspense></Catch>);

    await act(async () => {});

    expect(plain.container.textContent).toBe('failed');
    expect(view.container.textContent).toBe('failed');
    expect(error).toHaveBeenCalled();
    error.mockClear();
  });

  it('will leave portals, fragments and library children it does not restyle', () => {
    const target = document.body.appendChild(document.createElement('aside'));
    const received = vi.fn();

    function Plain(props: { children?: ReactNode }) {
      received(props.children);
      return null;
    }

    function Lib(props: Record<string, unknown>) {
      return createElement(Plain, props);
    }

    function Page() {
      return (
        <div>
          {createPortal('portal', target)}
          <Fragment>text</Fragment>
          <Lib _accent>child</Lib>
        </div>
      );
    }

    style(Page, { _accent: { color: 'red' } });
    render(<Page />);

    expect(target.textContent).toBe('portal');
    expect(received).toHaveBeenCalledWith('child');
  });
});

describe('scopes through unhosted code', () => {
  class Boundary extends ReactComponent<{ children: ReactNode; fallback?: ReactNode }> {
    render() {
      return <>{this.props.fallback}{this.props.children}</>;
    }
  }

  it('will style children and element props passed through a React class', () => {
    function Page() {
      return <Boundary fallback={<i _x>f</i>}><main _x>hi</main></Boundary>;
    }

    style(Page, { _x: { color: 'red' } });

    const { container } = render(<Page />);

    expect(container.querySelector('main')!.className).toBe('Page_x');
    expect(container.querySelector('i')!.className).toBe('Page_x');
  });

  it('will style what a context consumer renders', () => {
    const Theme = createContext('dark');

    function Page() {
      return <Theme.Consumer>{(mode) => <span _x>{mode}</span>}</Theme.Consumer>;
    }

    style(Page, { _x: { color: 'red' } });

    expect(render(<Page />).container.querySelector('span')!.className).toBe('Page_x');
  });

  it('will emit rules for what a context consumer renders on the server', () => {
    const Theme = createContext('dark');

    function Page() {
      return <section><Theme.Consumer>{(mode) => <span _x>{mode}</span>}</Theme.Consumer></section>;
    }

    style(Page, { _x: { color: 'red' } });

    const html = onServer(() => renderToString(<Page />));

    expect(html).toContain('<span class="Page_x">dark</span>');
    expect(html).toContain('.Page_x');
  });

  it('will keep rules apart for elements sharing one ref', () => {
    const Box = forwardRef<HTMLDivElement, { children?: ReactNode }>(function Box({ children }, ref) {
      return <div ref={ref}>{children}</div>;
    });

    function Page() {
      const register = () => {};
      return <><Box ref={register} _a><span _t>a</span></Box><Box ref={register} _b><b _t>b</b></Box></>;
    }

    style(Page, { _a: { _t: { color: 'red' } }, _b: { _t: { color: 'blue' } } });

    const { container } = render(<Page />);

    expect(getComputedStyle(container.querySelector('span')!).color).toBe('red');
    expect(getComputedStyle(container.querySelector('b')!).color).toBe('blue');
  });

  it('will restyle a memoized element when its scope changes', async () => {
    const Child = memo(function Child({ children }: { children: ReactNode }) {
      return <>{children}</>;
    });

    let flip!: () => void;

    function Page() {
      const [on, set] = useState(false);
      const body = useMemo(() => <Child><span _t>t</span></Child>, []);
      flip = () => set(true);
      return <div _on={on}>{body}</div>;
    }

    style(Page, { _t: { color: 'red' }, _on: { _t: { color: 'blue' } } });

    const { container } = render(<Page />);
    const span = container.querySelector('span')!;

    expect(getComputedStyle(span).color).toBe('red');
    await act(async () => flip());
    expect(getComputedStyle(span).color).toBe('blue');
  });

  it('will keep memo bailouts while the scope holds', async () => {
    const renders = vi.fn();

    const Plain = memo(function Plain({ n }: { n: number }) {
      renders('plain', n);
      return <i _t>{n}</i>;
    });

    const Custom = memo(function Custom({ n }: { n: number }) {
      renders('custom', n);
      return <b _t>{n}</b>;
    }, () => true);

    const Framed = memo(function Framed({ n }: { n: number }) {
      renders('framed', n);
      return <u>{n}</u>;
    });

    function Frame({ n }: { n: number }) {
      return <Framed n={n} />;
    }

    style(Frame, { color: 'red' });

    let bump!: (n: number) => void;

    function Page() {
      const [state, set] = useState({ n: 1 });
      bump = (n) => set({ n });
      return <div><Plain n={state.n} /><Custom n={state.n} /><Frame n={state.n} /></div>;
    }

    style(Page, {});
    render(<Page />);

    await act(async () => bump(1));
    await act(async () => bump(2));

    expect(renders.mock.calls).toEqual([['plain', 1], ['custom', 1], ['framed', 1], ['plain', 2], ['framed', 2]]);
  });

  it('will name wrappers after the component', () => {
    function Card() {
      return null;
    }

    Object.assign(Card, { displayName: 'Shown' });

    expect(wrap(Card).name).toBe('Card');
    expect((wrap(Card) as any).displayName).toBe('Shown');

    const Field = Object.assign(forwardRef(function Field() {
      return null;
    }), { displayName: 'Input' });

    expect((hosted(Field) as any).displayName).toBe('Input');
  });
});

describe('Portal', () => {
  const Portal = NeutralPortal as unknown as (props: { into: Element | DocumentFragment | string; children?: ReactNode }) => ReactNode;
  let target: HTMLElement;

  beforeEach(() => {
    target = document.body.appendChild(document.createElement('aside'));
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('will render into an element, styled by its author', () => {
    function Page() {
      return <div><Portal into={target}><p _note>portal</p></Portal></div>;
    }

    style(Page, { _note: { color: 'green' } });

    const { container, unmount } = render(<Page />);

    expect(target.querySelector('p')!.className).toBe('Page_note');
    expect(container.innerHTML).toBe('<div></div>');

    unmount();
    expect(target.innerHTML).toBe('');
  });

  it('will render several children without a key warning', () => {
    render(<Portal into={target}><h2>title</h2><p>body</p></Portal>);

    expect(target.innerHTML).toBe('<h2>title</h2><p>body</p>');
  });

  it('will render a portal a host-neutral library created, styled by its author', () => {
    class Dialog extends Component {
      render() {
        return neutrals(NeutralPortal, { into: target, children: [neutral('h2', { _title: true, children: 'title' }), neutral('p', { children: 'body' })] }, 'k') as ReactNode;
      }
    }

    style(Dialog, { _title: { color: 'green' } });
    render(<Dialog />);

    expect(target.innerHTML).toBe('<h2 class="Dialog_title">title</h2><p>body</p>');
  });

  it('will key a portal', () => {
    const element = (<Portal key={1} into={target}>keyed</Portal>) as unknown as { key: string };

    expect(element.key).toBe('1');
  });

  it('will render a portal from the dev runtime', () => {
    render(jsxDEV(NeutralPortal as any, { into: target, children: [jsxDEV('b', {}, undefined, false), jsxDEV('i', {}, undefined, false)] }, undefined, true));

    expect(target.innerHTML).toBe('<b></b><i></i>');
  });

  it('will resolve a selector', () => {
    target.id = 'modals';
    render(<Portal into="#modals">selected</Portal>);

    expect(target.textContent).toBe('selected');
  });

  it('will throw if a selector matches no element', () => {
    expect(() => <Portal into="#missing">x</Portal>).toThrow('Portal target "#missing" was not found.');
  });

  it('will throw if a selector matches several elements', () => {
    document.body.append(document.createElement('dialog'), document.createElement('dialog'));

    expect(() => <Portal into="dialog">x</Portal>).toThrow('Portal target "dialog" is ambiguous.');
  });

  it('will throw if the target is not a node', () => {
    expect(() => <Portal into={null as any}>x</Portal>).toThrow('Portal target is not an element or a fragment.');
  });

  it('will drop portal content on the server', () => {
    const html = onServer(() => renderToString(<div><Portal into="#modals">dropped</Portal></div>));

    expect(html).toBe('<div></div>');
  });
});

describe('host-neutral libraries', () => {
  it('will style a function component a library renders', () => {
    function Badge() {
      return neutral('b', { _on: true, children: 'badge' });
    }

    style(Badge, { _on: { color: 'green' } });

    class Card extends Component {
      render() {
        return neutrals('div', { children: [neutral(Badge, {}), neutral('i', {})] }) as ReactNode;
      }
    }

    const { container } = render(<Card />);

    expect(container.querySelector('b')!.className).toBe('Badge_on');
  });

  it('will style a piece held in a field by its own map', () => {
    function Piece() {
      return <span _on>piece</span>;
    }

    style(Piece, { _on: { color: 'green' } });

    class Owner extends Component {
      Piece = Piece;

      render() {
        return <this.Piece />;
      }
    }

    const { container } = render(<Owner />);

    expect(container.querySelector('span')!.className).toBe('Piece_on');
  });

  it('will leave app JSX alone when only a library uses the host', async () => {
    vi.resetModules();

    const { Component } = await import('@expressive/mvc');
    await import('.');
    const { jsx: lib } = await import('@expressive/jsx/jsx-runtime');

    function Link(props: { children?: unknown }) {
      return lib('a', { children: props.children });
    }

    const Forward = forwardRef((props: { children?: unknown }, ref) => lib('em', { ref, children: props.children }));

    class App extends Component {
      render() {
        return reactJsx('div', { _flag: '1', children: lib(Link, { children: lib(Forward, { children: reactJsx('span', { _x: '1' }) }) }) });
      }
    }

    const { container } = render(reactJsx(App as any, {}));

    expect(container.querySelector('div')!.getAttribute('_flag')).toBe('1');
    expect(container.querySelector('span')!.getAttribute('_x')).toBe('1');
  });

  it('will not apply library rules to app JSX passed into it', async () => {
    vi.resetModules();

    const { Component } = await import('@expressive/mvc');
    const { style } = await import('.');
    const { jsx: lib } = await import('@expressive/jsx/jsx-runtime');
    const received = vi.fn();

    class Card extends Component {
      render(props: { children?: unknown }) {
        return lib('section', { _x: true, children: props.children });
      }
    }

    style(Card, { _x: { color: 'red' }, _flag: { color: 'blue' } });

    function Thing(props: Record<string, unknown>) {
      received(props);
      return null;
    }

    const { container } = render(reactJsx(Card as any, {
      children: [reactJsx('span', { _x: '1' }, 'a'), reactJsx(Thing, { _Name: 'x', _flag: 'y' }, 'b')]
    }));

    expect(container.querySelector('section')!.className).toBe('Card_x');
    expect(container.querySelector('span')!.getAttribute('_x')).toBe('1');
    expect(container.querySelector('span')!.className).toBe('');
    expect(received).toHaveBeenCalledWith({ _Name: 'x', _flag: 'y' });
  });

  it('will resolve style values in a library class without a map', async () => {
    vi.resetModules();

    const { Component } = await import('@expressive/mvc');
    await import('.');
    const { jsx: lib } = await import('@expressive/jsx/jsx-runtime');

    function Inner() {
      return lib('p', { style: ['note', { color: 'blue' }] });
    }

    class Box extends Component {
      render() {
        return lib('div', { style: [{ color: 'red' }, { margin: 0 }], children: lib(Inner, {}) });
      }
    }

    const { container } = render(reactJsx(Box as any, {}));

    expect(container.querySelector('div')!.getAttribute('style')).toBe('color: red; margin: 0px;');
    expect(container.querySelector('p')!.className).toBe('note');
    expect(container.querySelector('p')!.getAttribute('style')).toBe('color: blue;');
  });

  it('will leave a forwarded style off the roots of a library class', async () => {
    vi.resetModules();

    const { Component } = await import('@expressive/mvc');
    await import('.');
    const { jsx: lib } = await import('@expressive/jsx/jsx-runtime');

    class Box extends Component {
      render(props: { style?: object }) {
        return lib('div', { children: lib('p', { style: props.style }) });
      }
    }

    class Plain extends Component {
      render() {
        return lib('section', {});
      }
    }

    const { container } = render(reactJsx('main', { children: [
      reactJsx(Box as any, { style: { color: 'red' } }, 'a'),
      reactJsx(Plain as any, { style: { color: 'blue' } }, 'b')
    ] }));

    expect(container.querySelector('div')!.hasAttribute('style')).toBe(false);
    expect(container.querySelector('p')!.getAttribute('style')).toBe('color: red;');
    expect(container.querySelector('section')!.getAttribute('style')).toBe('color: blue;');
  });

  it('will walk the render that first uses styled JSX', async () => {
    vi.resetModules();

    const { Component } = await import('@expressive/mvc');
    await import('.');
    const { jsx: styled } = await import('./jsx-runtime');

    class First extends Component {
      render() {
        return styled('div', { style: [{ color: 'red' }, { margin: 0 }] });
      }
    }

    const { container } = render(reactJsx(First as any, {}));

    expect(container.querySelector('div')!.getAttribute('style')).toBe('color: red; margin: 0px;');
  });

  it('will track a class once it writes library JSX or gains a map', async () => {
    vi.resetModules();

    const { Component } = await import('@expressive/mvc');
    const { style } = await import('.');
    const { jsx: lib } = await import('@expressive/jsx/jsx-runtime');
    const created = vi.fn();

    function Leaf() {
      useState(created);
      return null;
    }

    class Loader extends Component {
      ready = false;

      render() {
        return [reactJsx(Leaf, {}, 'leaf'), this.ready ? lib('div', { style: [{ color: 'red' }, { margin: 0 }] }, 'div') : null];
      }
    }

    const icon = lib('i', {}, 'icon');

    class Late extends Component {
      tick = 0;

      render() {
        return [this.tick, icon];
      }
    }

    let loader!: InstanceType<typeof Loader>;
    let late!: InstanceType<typeof Late>;
    const { container } = render(reactJsx('main', { children: [
      reactJsx(Loader as any, { is: (self: any) => void (loader = self) }, 'a'),
      reactJsx(Late as any, { is: (self: any) => void (late = self) }, 'b')
    ] }));

    style(Late, { color: 'green' });

    await act(async () => {
      loader.ready = true;
      late.tick++;
    });

    expect(container.querySelector('div')!.getAttribute('style')).toBe('color: red; margin: 0px;');
    expect(container.querySelector('i')!.className).toBe('Late');
    expect(created).toHaveBeenCalledTimes(1);
  });

  it('will style a library class the app places with React JSX', async () => {
    vi.resetModules();

    const { Component } = await import('@expressive/mvc');
    const { style } = await import('.');
    const { jsx: lib } = await import('@expressive/jsx/jsx-runtime');

    class Chip extends Component {
      Label() {
        return lib('i', { children: 'label' });
      }

      render() {
        return lib('b', { _on: true, children: lib(this.Label, {}) });
      }
    }

    style(Chip, { _on: { color: 'green' }, _Label: { color: 'blue' } });

    const { container } = render(reactJsx(Chip as any, {}));

    expect(container.querySelector('b')!.className).toBe('Chip_on');
    expect(container.querySelector('i')!.className).toBe('Chip_Label');
  });

  it('will report the original type of a hosted element', () => {
    function Badge() {
      return null;
    }

    const Memo = memo(Badge);

    expect(typeOf(neutral(Badge, {}))).toBe(Badge);
    expect(typeOf(neutral(Memo, {}))).toBe(Memo);
  });

  it('will place frozen props', () => {
    class Card extends Component {
      render() {
        return neutral('i', Object.freeze({ id: 'frozen' })) as ReactNode;
      }
    }

    expect(render(<Card />).container.querySelector('#frozen')).not.toBeNull();
  });

  it('will style a replaced method subcomponent by its own map', async () => {
    function Replacement() {
      return <h2>replaced</h2>;
    }

    style(Replacement, { color: 'green' });

    class Panel extends Component {
      tick = 0;

      Title() {
        return <h1>title</h1>;
      }

      render() {
        return <div data-tick={this.tick}><this.Title /></div>;
      }
    }

    style(Panel, { _Title: { color: 'purple' } });

    let panel!: Panel;
    const { container } = render(<Panel is={(self) => void (panel = self)} />);

    expect(container.querySelector('h1')!.className).toBe('Panel_Title');

    await act(async () => {
      panel.Title = Replacement;
      panel.tick++;
    });

    expect(container.querySelector('h2')!.className).toBe('Replacement');
  });
});
