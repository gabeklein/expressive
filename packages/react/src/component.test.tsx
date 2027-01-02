import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, vi, expect, it, describe } from 'vitest';
import React, { Suspense } from 'react';

import { collect, mockError, mockPromise, mockWarn, flushMicrotasks, revisions, preactDiffers, react19, reactOnly, reported, suspender } from '../test.setup';
import * as hot from '@expressive/mvc/hot';
import { observer } from '@expressive/mvc/observable';
import { Context, Model } from '@expressive/mvc';
import '.';
import { jsx as styledJsx } from './jsx-runtime';
import { Component, get, pending, ref, set } from '@expressive/mvc';
import { Redirect, Route, Router } from '@expressive/url';

it('will create and provide instance', () => {
  class Control extends Component {
    foo = 'bar';
  }

  const Value = () => Control.get().foo;

  render(
    <Control>
      <Value />
    </Control>
  );

  expect(screen).toHaveText('bar');
});

it('will render a Component whose own getter shares a host instance key', async () => {
  class Box extends Component {
    label = 'box';

    get base() {
      return this.label;
    }

    render() {
      return this.base;
    }
  }

  let box!: Box;
  render(<Box is={(b) => void (box = b)} />);
  expect(screen).toHaveText('box');

  await act(async () => (box.label = 'crate'));
  expect(screen).toHaveText('crate');
});

it('will not enumerate react internals on instance', () => {
  class Control extends Component {
    foo = 'bar';
    baz = 123;
  }

  let instance!: Control;
  render(<Control is={(c) => void (instance = c)} />);

  expect(Object.keys(instance).sort()).toEqual(['baz', 'foo']);
});

reactOnly.it('will transition Component dispatch', async () => {
  const gate = mockPromise<void>();

  class Control extends Component {
    value = 'a';
    fallback = (<i>loading</i>);

    render() {
      if (this.value === 'b') throw gate;
      return <span>{this.value}</span>;
    }
  }

  let instance!: Control;
  let settled = false;

  const view = render(<Control is={(current) => void (instance = current)} />);

  await act(async () => {
    pending(() => { instance.value = 'b'; }).then(() => (settled = true));
    await Promise.resolve();
  });

  expect(view.container.querySelector('i')).toBeNull();
  expect(view.container.textContent).toBe('a');
  expect(settled).toBe(false);

  instance.value = 'c';
  gate.resolve();
  await act(async () => {});

  expect(view.container.textContent).toBe('c');
  expect(settled).toBe(true);
});

reactOnly.it('will not commit mixed revisions across repeated placement', async () => {
  const { commits, slow, reveal } = revisions(() => (instance.revision = 2));

  class Control extends Component {
    revision = 1;

    render() {
      const { revision } = this;

      slow();

      return <span>{revision}</span>;
    }
  }

  const instance = Control.new();
  const view = reveal(Array.from({ length: 40 }, (_, index) => <div key={index}>{instance}</div>));

  await waitFor(() => {
    expect(view.container.querySelectorAll('span')).toHaveLength(40);
  });

  expect(new Set(commits[0]).size).toBe(1);
});

describe('ref prop', () => {
  preactDiffers('will populate ref object with instance', () => {
    class Control extends Component {
      foo = 'bar';
    }

    const ref = React.createRef<Control>();
    const screen = render(<Control ref={ref} />);

    expect(ref.current).toBeInstanceOf(Control);
    expect(ref.current!.foo).toBe('bar');

    act(screen.unmount);
    expect(ref.current).toBe(null);
  });

  it('will invoke callback ref with instance', () => {
    class Control extends Component {}

    const cb = vi.fn();
    const screen = render(<Control ref={cb} />);

    expect(cb).toBeCalled();
    expect(cb.mock.calls[0][0]).toBeInstanceOf(Control);

    act(screen.unmount);
    expect(cb).toBeCalledTimes(2);
    expect(cb.mock.calls[1][0]).toBe(null);
  });
});

describe('new method', () => {
  it('will call new and is once', () => {
    const didCreate = vi.fn();
    const is = vi.fn();

    class Test extends Component {
      protected new() {
        didCreate();
      }
    }

    const element = render(<Test is={is} />);

    element.rerender(<Test is={is} />);

    expect(didCreate).toBeCalledTimes(1);
    expect(is).toBeCalledTimes(1);
  });
});

describe('effects at commit', () => {
  it.each([false, true])('will run an effect from new() once committed (strict: %s)', async (reactStrictMode) => {
    const effect = vi.fn();

    class Test extends Component {
      protected new() {
        this.get(effect);
      }
    }

    render(<Test />, { reactStrictMode });

    expect(effect).not.toBeCalled();

    await flushMicrotasks();
    expect(effect).toBeCalledTimes(1);
  });
});

describe('element props', () => {
  class Foo extends Component {
    /** Hover over this prop to see description. */
    value?: string = undefined;
  }

  it('will assign values to instance', () => {
    function Check() {
      expect(Foo.get().value).toBe('foobar');
      return null;
    }

    render(
      <Foo value="foobar">
        <Check />
      </Foo>
    );
  });

  it('will only offer settable members as JSX props', () => {
    class Bar extends Component {
      value = 0;
      onClick = () => {};
      readonly id = 1;
      get computed() { return this.value * 2 }
    }

    render(<Bar value={1} onClick={() => {}} />);

    // @ts-expect-error - get-only accessor is not a settable prop
    (() => <Bar computed={4} />);

    // @ts-expect-error - readonly field is not a settable prop
    (() => <Bar id={2} />);
  });

  it('will infer generic props', () => {
    class Table<T> extends Component {
      rows: T[] = [];
      pick?: (row: T) => void = undefined;
    }

    render(<Table rows={[{ name: 'a' }]} pick={(row) => row.name} />);
    render(<Table<{ name: string }> rows={[]} pick={(row) => row.name} />);

    // @ts-expect-error - row is inferred from rows
    (() => <Table rows={[{ name: 'a' }]} pick={(row) => row.age} />);
  });

  it('will trigger set instruction', () => {
    class Foo extends Component {
      value = set('foobar', didSet);
    }

    const didSet = vi.fn();

    render(<Foo value="barfoo" />);

    expect(didSet).toBeCalled();
  });

  it('will override method', async () => {
    class Test extends Component {
      callback() {
        return 'foo';
      }

      render() {
        return <span>{this.callback()}</span>;
      }
    }

    const element = render(<Test callback={() => 'bar'} />);
    expect(screen).toHaveText('bar');

    element.rerender(<Test callback={() => 'baz'} />);
    expect(screen).toHaveText('baz');
  });

  it('will not assign foreign values', () => {
    function Check() {
      // @ts-expect-error
      expect(Foo.get().nonValue).toBeUndefined();
      return null;
    }

    render(
      // @ts-expect-error
      <Foo nonValue="foobar">
        <Check />
      </Foo>
    );
  });
});

describe('element children', () => {
  it('will handle multiple elements', () => {
    class Control extends Component {
      foo = 'bar';
    }

    const screen = render(
      <Control foo="sd">
        <span>Hello</span>
        <span>World</span>
      </Control>
    );

    expect(screen).toHaveText('Hello');
    expect(screen).toHaveText('World');
  });

  it('will notify parent', async () => {
    class Control extends Component {
      children = set<React.ReactNode>(undefined, didUpdate);
    }

    const didUpdate = vi.fn();
    const screen = render(<Control>Hello</Control>);

    expect(screen).toHaveText('Hello');
    expect(didUpdate).toBeCalled();
  });

  it('will accept arbitrary children with render', () => {
    const symbol = Symbol('foo');

    class Control extends Component {
      render(props = {} as { children: symbol }) {
        expect(props.children).toBe(symbol);
        return 'Hello';
      }
    }

    const screen = render(<Control>{symbol}</Control>);

    expect(screen).toHaveText('Hello');
  });
});

describe('props property', () => {
  it('will update on rerender', () => {
    class Control extends Component {
      render(props = {} as { value: string }) {
        return <>{props.value}</>;
      }
    }

    const { rerender } = render(<Control value="foo" />);
    expect(screen).toHaveText('foo');

    rerender(<Control value="bar" />);
    expect(screen).toHaveText('bar');
  });

  it('will be observable', async () => {
    const didUpdate = vi.fn();

    class Control extends Component {
      protected new() {
        this.get(({ props }, keys) => {
          didUpdate(props);
        });
      }

      render(props = {} as { value: string }) {
        return <>{props.value}</>;
      }
    }

    const { rerender } = render(<Control value="foo" />);

    await flushMicrotasks();
    expect(didUpdate).toBeCalledWith({ value: 'foo' });

    await act(async () => {
      rerender(<Control value="bar" />);
    });

    expect(didUpdate).toBeCalledWith({ value: 'bar' });
    expect(didUpdate).toBeCalledTimes(2);
  });

  preactDiffers('will not cause redundant render', async () => {
    const didRender = vi.fn();
    let control: Control;

    class Control extends Component {
      new() {
        control = this;
      }

      render(props = {} as { value: string }) {
        didRender();
        return <>{props.value}</>;
      }
    }

    const { rerender } = render(<Control value="foo" />);

    expect(didRender).toBeCalled();

    rerender(<Control value="bar" />);

    await expect(control!).toHaveUpdated();

    expect(didRender).toBeCalledTimes(2);
  });
});

describe('without styled JSX', () => {
  it('will render props as written', () => {
    const received = vi.fn();
    const className = () => 'active';

    function Lib(props: Record<string, unknown>) {
      received(props);
      return null;
    }

    let seen: unknown;

    class Card extends Component {
      render(props = {} as { style?: React.CSSProperties }) {
        seen = props.style;
        return <section><div style={props.style} /><Lib className={className} __scope={1} /></section>;
      }
    }

    const inline = { color: 'red' };
    const { container } = render(<Card style={inline} />);

    expect(seen).toBe(inline);
    expect(container.querySelector('section')!.hasAttribute('style')).toBe(false);
    expect(container.querySelector('div')!.getAttribute('style')).toBe('color: red;');
    expect(received).toHaveBeenCalledWith({ className, __scope: 1 });
  });

  reactOnly.it('will not remount a mounted Component once styled JSX starts', async () => {
    const created = vi.fn();

    function Leaf() {
      React.useState(created);
      return null;
    }

    class Shell extends Component {
      tick = 0;

      render() {
        return <div data-tick={this.tick}><Leaf /></div>;
      }
    }

    let shell!: Shell;
    render(<Shell is={(self) => void (shell = self)} />);

    styledJsx('i', {});
    await act(async () => void shell.tick++);

    expect(created).toHaveBeenCalledTimes(1);
  });
});

describe('render method', () => {
  it('will be element output', () => {
    class Control extends Component {
      foo = 'bar';

      render(props = {} as { bar: string }) {
        return (
          <>
            <span>{props.bar}</span>
            <span>{this.foo}</span>
          </>
        );
      }
    }

    const screen = render(<Control bar="foo" />);

    expect(screen).toHaveText('foo');
    expect(screen).toHaveText('bar');
  });

  it('will update when a Model fetched via this.get changes', async () => {
    class Auth extends Model {
      name = 'foo';
    }

    class Control extends Component {
      render() {
        return <span>{this.get(Auth).name}</span>;
      }
    }

    const auth = Auth.new(Context.root);
    const screen = render(<Control />);

    expect(screen).toHaveText('foo');

    await act(async () => {
      auth.name = 'bar';
      await auth.set();
    });

    expect(screen).toHaveText('bar');
    screen.unmount();
    auth.set(null);
  });

  it('will accept function component', async () => {
    function FunctionComponent(
      this: ClassComponent,
      props = {} as { name: string }
    ) {
      return (
        <div>
          {this.salutation} {props.name}
        </div>
      );
    }

    class ClassComponent extends Component {
      salutation = 'Hello';
      render = FunctionComponent;
    }

    const screen = render(<ClassComponent name="World" />);

    expect(screen).toHaveText('Hello World');

    screen.rerender(<ClassComponent salutation="Bonjour" name="React" />);

    expect(screen).toHaveText('Bonjour React');
  });

  it('will ignore children not handled', () => {
    class Control extends Component {
      render(props = {} as { value: string }) {
        return <>{props.value}</>;
      }
    }

    const screen = render(
      // render declares props but no children, so children should be rejected
      // @ts-expect-error
      <Control value="Goodbye">Hello</Control>
    );

    expect(screen).toHaveText('Goodbye');
    expect(screen).not.toHaveText('Hello');
  });

  it('will accept all-optional render props', () => {
    type ControlProps = {
      base?: string;
      children?: React.ReactNode;
    };

    class Control extends Component {
      render(props: ControlProps = {}) {
        return <>{props.base || props.children}</>;
      }
    }

    const screen = render(<Control base="home" />);

    expect(screen).toHaveText('home');
  });

  it('will handle children if managed by this', () => {
    class Control extends Component {
      children = set<React.ReactNode>();

      render(props = {} as { value: string }) {
        return (
          <>
            <span>{props.value}</span>
            {this.children}
          </>
        );
      }
    }

    const screen = render(<Control value="Hello">World</Control>);

    expect(screen).toHaveText('Hello');
    expect(screen).toHaveText('World');
  });

  it('will accept a function child declared by render', () => {
    class Column<T = any> extends Component {
      label = '';

      render(props = {} as { children?: (value: T) => React.ReactNode }) {
        return <span>{this.label}{props.children?.(2 as T)}</span>;
      }
    }

    const screen = render(
      <Column<number> label="n=">{(x) => x.toFixed(1)}</Column>
    );

    expect(screen).toHaveText('n=2.0');

    void (
      // @ts-expect-error
      <Column<number>>{(x: string) => x}</Column>
    );
  });

  it('will refresh on update', async () => {
    class Control extends Component {
      value = 'bar';

      render() {
        return <span>{this.value}</span>;
      }
    }

    let control: Control;
    const screen = render(<Control is={(x) => void (control = x)} />);

    expect(screen).toHaveText('bar');

    await act(async () => {
      control.value = 'foo';
      await control.set();
    });

    expect(screen).toHaveText('foo');
  });
});

describe('suspense', () => {
  it('will render and update fallback from property or prop', async () => {
    class Foo extends Component {
      fallback = (<span>Loading!</span>);
      value = set<string>();
    }

    let foo!: Foo;
    const Consumer = () => Foo.get().value;

    const element = render(
      <Foo is={(x) => void (foo = x)}>
        <Consumer />
      </Foo>
    );

    expect(element).toHaveText('Loading!');

    await act(async () => {
      foo.fallback = <span>Loading...</span>;
      await flushMicrotasks();
    });

    expect(element).toHaveText('Loading...');

    element.rerender(
      <Foo fallback={<span>Waiting</span>}>
        <Consumer />
      </Foo>
    );

    expect(element).toHaveText('Waiting');

    await act(async () => (foo.value = 'Hello World'));

    expect(element).toHaveText('Hello World');
  });

  it('will fallback when own render suspends', async () => {
    class Foo extends Component {
      value = set<string>();
      fallback = (<span>Loading!</span>);
      render() {
        return this.value;
      }
    }

    let foo!: Foo;

    const element = render(<Foo is={(x) => void (foo = x)} />);

    expect(element).toHaveText('Loading!');

    await act(async () => {
      foo.value = 'Hello World';
    });

    expect(element).toHaveText('Hello World');
  });

  it.each([
    ['will bubble to an ancestor if fallback is false', false as const, 'OUTER'],
    ['will catch its own subtree by default', <span>INNER</span>, 'INNER']
  ])('%s', async (_, fallback, expected) => {
    const ready = mockPromise<void>();
    let done = false;

    ready.then(() => (done = true));

    const Slow = () => {
      if (!done) throw ready;
      return <span>Hello World</span>;
    };

    class Boundary extends Component {
      fallback = fallback;
    }

    const element = render(
      <React.Suspense fallback={<span>OUTER</span>}>
        <Boundary>
          <Slow />
        </Boundary>
      </React.Suspense>
    );

    expect(element).toHaveText(expected);

    await act(async () => ready.resolve());

    expect(element).toHaveText('Hello World');
  });
});

describe('lazy child', () => {
  type Module = { default: () => React.ReactNode };

  it('will suspend into fallback, then resolve in place', async () => {
    const module = mockPromise<Module>();
    const Page = React.lazy(() => module);
    const created = vi.fn();
    let host!: Host;

    class Host extends Component {
      fallback = (<span>loading</span>);
      marker = 'initial';
    }

    const element = render(
      <Host is={(x) => { created(); host = x; }}>
        <Page />
      </Host>
    );

    expect(element).toHaveText('loading');
    host.marker = 'kept';

    await act(async () => {
      module.resolve({ default: () => <span>page</span> });
      await module;
    });

    expect(element).toHaveText('page');
    expect(element).not.toHaveText('loading');
    expect(created).toHaveBeenCalledTimes(1);
    expect(host.marker).toBe('kept');
  });

  reactOnly.it('will hold current content while a pending swap to a lazy child loads', async () => {
    const module = mockPromise<Module>();
    const Page = React.lazy(() => module);
    let host!: Host;

    class Host extends Component {
      fallback = (<span>loading</span>);
      page = 'home';

      render() {
        return this.page == 'home' ? <span>home</span> : <Page />;
      }
    }

    const element = render(<Host is={(x) => void (host = x)} />);

    expect(element).toHaveText('home');

    await act(async () => {
      pending(() => { host.page = 'lazy'; });
    });

    expect(element).toHaveText('home');
    expect(element).not.toHaveText('loading');

    await act(async () => {
      module.resolve({ default: () => <span>page</span> });
      await module;
    });

    expect(element).toHaveText('page');
  });
});

describe('unmount', () => {
  it.each([false, true])('will dispose instance (strict: %s)', async (reactStrictMode) => {
    const didDispose = vi.fn();

    class Control extends Component {
      protected new() {
        return didDispose;
      }
    }

    const element = render(<Control />, { reactStrictMode });

    expect(didDispose).not.toBeCalled();

    element.unmount();
    if (reactStrictMode) await flushMicrotasks();

    expect(didDispose).toBeCalled();
  });
});

describe('state props on rerender', () => {
  it('will update and clear omitted instance value', () => {
    class Control extends Component {
      value?: string = 'initial';

      render() {
        return <span>{this.value || 'empty'}</span>;
      }
    }

    const element = render(<Control value="first" />);

    expect(screen).toHaveText('first');

    element.rerender(<Control value="second" />);

    expect(screen).toHaveText('second');

    element.rerender(<Control />);

    expect(screen).toHaveText('empty');
  });

  it('will ignore update after instance destroyed', async () => {
    class Control extends Component {
      value = 'foo';

      render() {
        return <span>{this.value}</span>;
      }
    }

    let instance!: Control;
    const view = render(<Control value="bar" is={(c) => void (instance = c)} />);

    expect(screen).toHaveText('bar');

    await act(async () => instance.set(null));

    view.rerender(<Control value="baz" />);

    expect(screen).toHaveText('bar');
  });

  it.each([
    ['will own a fresh state passed as prop', false, true],
    ['will not own an active state passed as prop', true, false]
  ])('%s', (_, active, destroyed) => {
    class Thing extends Model {
      value = 'foo';
    }

    class Control extends Component {
      thing?: Thing = undefined;

      render() {
        return <span>{this.thing!.value}</span>;
      }
    }

    const thing = active ? Thing.new() : new Thing();
    const view = render(<Control thing={thing} />);

    expect(screen).toHaveText('foo');

    view.unmount();

    expect(thing.get(null)).toBe(destroyed);
  });
});

describe('render override', () => {
  it('will stay reactive through super.render', async () => {
    class Frame extends Component {
      title = 'Base';

      render(props = {} as { children?: React.ReactNode }) {
        return (
          <article>
            <h2>{this.title}</h2>
            {props.children}
          </article>
        );
      }
    }

    class Page extends Frame {
      body = 'Hello';

      render() {
        return super.render({ children: <p>{this.body}</p> });
      }
    }

    let instance!: Page;
    render(<Page is={(x) => void (instance = x)} />);

    expect(screen).toHaveText('Base');
    expect(screen).toHaveText('Hello');

    await act(async () => {
      instance.title = 'Updated';
    });

    expect(screen).toHaveText('Updated');

    await act(async () => {
      instance.body = 'World';
    });

    expect(screen).toHaveText('World');
  });

  it('will replace base render in a subclass', () => {
    class Frame extends Component {
      render() {
        return <article>frame</article>;
      }
    }

    class Page extends Frame {
      render() {
        return <p>page</p>;
      }
    }

    render(<Page />);

    expect(screen).toHaveText('page');
    expect(screen).not.toHaveText('frame');
  });
});

describe('subcomponents', () => {
  const error = mockError();

  it('will render last values after owner destroyed', async () => {
    class Control extends Component {
      value = 'foo';

      Inner() {
        return <span>{this.value}</span>;
      }

      render() {
        return <this.Inner />;
      }
    }

    let instance!: Control;
    const view = render(<Control is={(c) => void (instance = c)} />);

    expect(screen).toHaveText('foo');

    await act(async () => instance.set(null));

    view.rerender(<Control />);

    expect(screen).toHaveText('foo');
    expect(error).not.toBeCalled();
  });

  describe('held class', () => {
    class Row extends Component {
      label = 'row';

      render() {
        return <span>{this.label}</span>;
      }
    }

    class Item extends Model {
      label = 'item';
    }

    class Legacy {
      label = 'legacy';
    }

    it.each([
      ['a Component class', Row],
      ['a Model class', Item],
      ['a plain class', Legacy]
    ])('will keep %s in a PascalCase field as itself', (_, Type) => {
      class Table extends Component {
        Row = Type;
      }

      const table = Table.new();

      expect(table.Row).toBe(Type);
      expect(() => new (table.Row as any)({})).not.toThrow();
    });

    it('will render a Component class held in a PascalCase field', () => {
      class Table extends Component {
        Row = Row;

        render() {
          return <this.Row label="first" />;
        }
      }

      render(<Table />);

      expect(screen).toHaveText('first');
      expect(error).not.toBeCalled();
    });

    it('will render a Component class assigned after render', async () => {
      class Table extends Component {
        label = 'first';

        Row(props: { label: string }): React.ReactNode {
          return <b>{props.label}</b>;
        }

        render() {
          return <this.Row label={this.label} />;
        }
      }

      let table!: Table;
      render(<Table is={(x) => void (table = x)} />);

      expect(screen).toHaveText('first');

      await act(async () => {
        table.Row = Row as any;
        table.label = 'second';
      });

      expect(table.Row).toBe(Row);
      expect(screen).toHaveText('second');
      expect(error).not.toBeCalled();
    });
  });

  it('will render from owner not yet activated', () => {
    class Control extends Component {
      value = 'foo';

      Sidebar() {
        return <span>{this.value}</span>;
      }
    }

    const control = new Control({});

    render(<control.Sidebar />);

    expect(screen).toHaveText('foo');
  });

  it.each([false, true])('will wrap PascalCase method as reactive component (strict: %s)', async (reactStrictMode) => {
    class Dashboard extends Component {
      label = 'Hello';

      Sidebar() {
        return <span>{this.label}</span>;
      }

      render() {
        return <this.Sidebar />;
      }
    }

    let instance!: Dashboard;
    render(<Dashboard is={(x) => void (instance = x)} />, { reactStrictMode });

    await flushMicrotasks();

    expect(screen).toHaveText('Hello');

    await act(async () => {
      instance.label = 'Updated';
    });

    expect(screen).toHaveText('Updated');
  });

  it('will be accessible via context get', () => {
    class Dashboard extends Component {
      Sidebar() {
        return <span>Sidebar Content</span>;
      }

      render() {
        return this.props.children;
      }
    }

    const Child = () => {
      const { Sidebar } = Dashboard.get();
      return <Sidebar />;
    };

    render(
      <Dashboard>
        <Child />
      </Dashboard>
    );

    expect(screen).toHaveText('Sidebar Content');
  });

  describe('assigned function', () => {
    class Dashboard extends Component {
      content = 'value';

      Sidebar(): React.ReactNode {
        return null;
      }

      // for coverage
      Ignore = 3;

      render() {
        return <this.Sidebar />;
      }
    }

    function Sidebar(this: Dashboard) {
      return <span>Sidebar {this.content}</span>;
    }

    class Field extends Dashboard {
      Sidebar = Sidebar;
    }

    class Assigned extends Dashboard {
      constructor(props: {}) {
        super(props);
        this.Sidebar = Sidebar as any;
      }
    }

    it.each([
      ['a class field', Field, undefined],
      ['the constructor', Assigned, undefined],
      ['activation', Dashboard, (x: Dashboard) => (x.Sidebar = Sidebar as any)]
    ])('will wrap a function assigned in %s', async (_, Type, assign) => {
      let instance!: Dashboard;

      render(<Type is={(x: any) => void ((instance = x), assign?.(x))} />);

      expect(screen).toHaveText('Sidebar value');

      await act(async () => {
        instance.content = 'updated';
      });

      expect(screen).toHaveText('Sidebar updated');
    });
  });

  it('will allow override via setter', async () => {
    class Dashboard extends Component {
      value = 'Original';

      Sidebar() {
        return <span>{this.value}</span>;
      }

      render() {
        return <this.Sidebar />;
      }
    }

    let instance!: Dashboard;
    render(<Dashboard is={(x) => void (instance = x)} />);

    expect(screen).toHaveText('Original');

    await act(async () => {
      instance.Sidebar = function (this: Dashboard) {
        return <span>Replaced: {this.value}</span>;
      } as any;
      instance.value = 'yes';
    });

    expect(screen).toHaveText('Replaced: yes');
  });

  it('will inherit from parent class', () => {
    class Base extends Component {
      Header() {
        return <span>Header</span>;
      }
    }

    class Page extends Base {
      render() {
        return <this.Header />;
      }
    }

    render(<Page />);

    expect(screen).toHaveText('Header');
  });

  it('will compose elements from subclass', () => {
    class Base extends Component {
      Before(): React.ReactNode {
        return null;
      }

      After(): React.ReactNode {
        return null;
      }

      render() {
        return (
          <>
            <this.Before />
            <span>Main</span>
            <this.After />
          </>
        );
      }
    }

    class Page extends Base {
      Before() {
        return <span>Header</span>;
      }

      After() {
        return <span>Footer</span>;
      }
    }

    const element = render(<Page />);

    expect(element).toHaveText('Header');
    expect(element).toHaveText('Main');
    expect(element).toHaveText('Footer');
  });

  it('will accept props', () => {
    class Dashboard extends Component {
      Sidebar(props: { label: string }) {
        return <span>{props.label}</span>;
      }

      render() {
        return <this.Sidebar label="Dynamic Label" />;
      }
    }

    render(<Dashboard />);

    expect(screen).toHaveText('Dynamic Label');
  });

  it('will render usages independently', async () => {
    const renders = { a: 0, b: 0 };

    class Dashboard extends Component {
      label = 'Hello';

      Sidebar(props: { id: 'a' | 'b' }) {
        renders[props.id]++;
        return (
          <span>
            {props.id}: {this.label}
          </span>
        );
      }

      render() {
        return (
          <>
            <this.Sidebar id="a" />
            <this.Sidebar id="b" />
          </>
        );
      }
    }

    let instance!: Dashboard;
    render(<Dashboard is={(x) => void (instance = x)} />);

    expect(screen).toHaveText('a: Hello');
    expect(screen).toHaveText('b: Hello');

    await act(async () => {
      instance.label = 'World';
    });

    expect(screen).toHaveText('a: World');
    expect(screen).toHaveText('b: World');
    expect(renders.a).toBeGreaterThan(1);
    expect(renders.b).toBeGreaterThan(1);
  });

  it('will refresh independently based on subscriptions', async () => {
    const renders = { a: 0, b: 0 };

    class Dashboard extends Component {
      x = 'x';
      y = 'y';

      Display(props: { which: 'a' | 'b' }) {
        renders[props.which]++;
        return <span>{props.which === 'a' ? this.x : this.y}</span>;
      }

      render() {
        return (
          <>
            <this.Display which="a" />
            <this.Display which="b" />
          </>
        );
      }
    }

    let instance!: Dashboard;
    render(<Dashboard is={(x) => void (instance = x)} />);

    expect(screen).toHaveText('x');
    expect(screen).toHaveText('y');

    const before = { ...renders };

    await act(async () => {
      instance.x = 'x2';
    });

    expect(screen).toHaveText('x2');
    expect(screen).toHaveText('y');

    // only the "a" instance should have re-rendered
    expect(renders.a).toBe(before.a + 1);
    expect(renders.b).toBe(before.b);
  });
});

describe('hot patch', () => {
  const version = (text: string) => {
    class Control extends Component {
      value = 1;

      Label() {
        return <b>{text}</b>;
      }

      render() {
        const { value, Label } = this;
        return <><Label />{value}</>;
      }
    }
    return Control;
  };

  it('will patch a subcomponent in place', async () => {
    const Control = version('before');

    hot.accept('subcomponent-live', { Control });

    const element = render(<Control value={2} />);

    expect(element.container.textContent).toBe('before2');

    await act(async () => void hot.accept('subcomponent-live', { Control: version('after') }));

    expect(element.container.textContent).toBe('after2');
  });

  it('will patch a subcomponent for new instances', () => {
    const Control = version('before');

    hot.accept('subcomponent-new', { Control });
    render(<Control />).unmount();
    hot.accept('subcomponent-new', { Control: version('after') });

    expect(render(<Control />).container.textContent).toBe('after1');
  });
});

describe('strict mode', () => {
  it('will construct once per kept instance', async () => {
    const warn = mockWarn();
    const didCreate = vi.fn();
    const didDestroy = vi.fn();

    class Child extends Model {
      new() {
        didCreate();
        return didDestroy;
      }
    }

    class Control extends Component {
      child = new Child();
      #secret = 'bar';

      render() {
        return <span>{this.reveal()}</span>;
      }

      reveal() {
        return this.#secret;
      }
    }

    const element = render(
      <React.StrictMode>
        <Control />
      </React.StrictMode>
    );

    await flushMicrotasks();

    expect(screen).toHaveText('bar');
    expect(didCreate).toBeCalledTimes(1);
    expect(didDestroy).not.toBeCalled();
    expect(warn).not.toBeCalled();

    element.unmount();
    await flushMicrotasks();

    expect(didDestroy).toBeCalledTimes(1);
  });

  it('will refresh via property and props update', async () => {
    const didRender = vi.fn();
    let instance!: Control;

    class Control extends Component {
      foo = 'bar';

      new() {
        instance = this;
      }

      render() {
        didRender(this.foo);
        return <span>{this.foo}</span>;
      }
    }

    const element = render(<Control />, { reactStrictMode: true });

    await flushMicrotasks();

    expect(screen).toHaveText('bar');

    await act(async () => {
      instance.foo = 'baz';
    });

    expect(screen).toHaveText('baz');
    expect(didRender).toBeCalledWith('baz');

    element.rerender(<Control foo="qux" />);

    await flushMicrotasks();

    expect(screen).toHaveText('qux');
    expect(didRender).toBeCalledWith('qux');
  });

  reactOnly.it('will survive define-semantics field clobber', async () => {
    const didAttemptConstruct = vi.fn();

    class Control extends Component {
      foo = 'foo';

      constructor(props: any, ...rest: any[]) {
        didAttemptConstruct();
        super(props, ...rest);
      }
    }

    let instance!: Control;
    render(
      <React.StrictMode>
        <Control is={(is) => void (instance = is)} />
      </React.StrictMode>
    );

    expect(didAttemptConstruct).toBeCalledTimes(2);

    const effect = vi.fn();
    instance.get(($) => {
      effect($.foo);
    });

    await flushMicrotasks();
    expect(effect).toBeCalledWith('foo');
    instance.foo = 'bar';

    await instance.set();

    expect(effect).toBeCalledWith('bar');
  });

  reactOnly.it('will construct twice then init once', async () => {
    const order: string[] = [];

    class Control extends Component {
      constructor(props: any, ...rest: any[]) {
        super(props, ...rest);
        order.push('construct');
      }
    }

    Control.on({ setup: () => void order.push('init') });

    render(
      <React.StrictMode>
        <Control />
      </React.StrictMode>
    );

    await flushMicrotasks();

    expect(order).toEqual(['construct', 'construct', 'init']);
  });

  reactOnly.it('will outlive content which suspends again', async () => {
    let gate: Promise<void> | undefined;
    let instance!: Control;

    class Control extends Component {
      foo = 'bar';

      render() {
        return this.foo;
      }
    }

    const Gate = () => {
      if (gate) throw gate;
      return null;
    };

    const App = () => (
      <Suspense fallback="loading">
        <Control is={(x) => void (instance = x)} />
        <Gate />
      </Suspense>
    );

    const element = render(<App />, { reactStrictMode: true });

    for (let i = 0; i < 2; i++) {
      const pending = mockPromise<void>();

      gate = pending;
      element.rerender(<App />);
      expect(screen).toHaveText('loading');

      await act(async () => {
        gate = undefined;
        pending.resolve();
      });
    }

    await act(async () => void (instance.foo = 'baz'));

    expect(element.container.textContent).toBe('baz');
    expect(instance.get(null)).toBe(false);
  });

  reactOnly.it('will outlive the discarded half of a double render', async () => {
    let instance!: Control;

    class Control extends Component {
      foo = 'bar';

      render() {
        return this.foo;
      }
    }

    render(<Control is={(x) => void (instance = x)} />, { reactStrictMode: true });
    await act(collect);
    await act(async () => void (instance.foo = 'baz'));

    expect(screen).toHaveText('baz');
    expect(instance.get(null)).toBe(false);
  });
});

describe('for', () => {
  class Session extends Model {
    name = 'none';
  }

  function Name() {
    return <>{Session.get().name}</>;
  }

  it('will provide a Component instance and render children as-is', () => {
    const calls = vi.fn();

    class Panel extends Component {
      label = 'panel';

      render() {
        calls();
        return <section>own</section>;
      }
    }

    function Read() {
      return <b>{Panel.get().label}</b>;
    }

    const panel = Panel.new();
    const view = render(<Component for={panel}><Read /></Component>);

    expect(view.container.textContent).toBe('panel');
    expect(calls).not.toHaveBeenCalled();
    view.unmount();
  });

  it('will render children when a method provides its own instance', () => {
    const calls = vi.fn();

    class Table extends Component {
      Body(props: { children?: React.ReactNode }) {
        return <Component for={this as Table}>{props.children}</Component>;
      }

      render() {
        calls();
        return <this.Body><b>rows</b></this.Body>;
      }
    }

    const view = render(<Table />);

    expect(view.container.textContent).toBe('rows');
    expect(calls).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('will construct, provide, release and destroy a class', async () => {
    const released = vi.fn();
    let session!: Owned;

    class Owned extends Session {
      protected new() {
        this.get(() => released);
      }
    }

    const view = render(
      <Component for={Owned} name="Ada" is={(s: Owned) => void (session = s)}>
        <Name />
      </Component>
    );

    expect(screen).toHaveText('Ada');

    await flushMicrotasks();
    view.unmount();

    expect(released).toBeCalledTimes(1);
    expect(session.get(null)).toBe(true);
  });

  it('will hold a constructed class until the provider commits', async () => {
    const effect = vi.fn();

    class Owned extends Session {
      protected new() {
        this.get(effect);
      }
    }

    render(<Component for={Owned}>{null}</Component>);

    expect(effect).not.toBeCalled();

    await flushMicrotasks();
    expect(effect).toBeCalledTimes(1);
  });

  it('will provide an instance without owning it', async () => {
    const session = Session.new();

    const view = render(
      <Component for={session} name="Ada">
        <Name />
      </Component>
    );

    view.rerender(
      <Component for={session} name="Grace">
        <Name />
      </Component>
    );

    await act(async () => {});

    expect(screen).toHaveText('Grace');

    view.unmount();

    expect(session.get(null)).toBe(false);
  });

  it('will keep one provided class under StrictMode', async () => {
    const made: Session[] = [];

    class Tracked extends Session {
      protected new() {
        made.push(this);
      }
    }

    function Read() {
      return <>{String(made.indexOf(Tracked.get().is))}</>;
    }

    const view = render(
      <React.StrictMode>
        <Component for={Tracked}>
          <Read />
        </Component>
      </React.StrictMode>
    );

    expect(made).toHaveLength(1);
    expect(screen).toHaveText('0');

    view.unmount();
    await flushMicrotasks();

    expect(made[0].get(null)).toBe(true);
  });

  it('will replace an instance made each render', async () => {
    const made: Session[] = [];

    function Read() {
      return <>{String(made.indexOf(Session.get().is))}</>;
    }

    function View({ n }: { n: number }) {
      const session = new Session();
      made.push(session);
      return <Component for={session} name={String(n)}><Read /></Component>;
    }

    const view = render(<View n={0} />);

    view.rerender(<View n={1} />);
    await act(async () => {});

    const live = made.filter((s) => !s.get(null));

    expect(live).toHaveLength(1);
    expect(screen).toHaveText(String(made.indexOf(live[0])));

    view.unmount();

    expect(made.every((s) => s.get(null))).toBe(true);
  });

  it('will type attributes from for', () => {
    class Typed extends Model {
      name = '';
      age = 0;
    }

    class Sub extends Component {}
    class Panel extends Component {
      label = '';
      render(props: { tone?: string }) {
        return props.tone;
      }
    }
    class Quiet extends Component {
      fallback = null;
    }
    const panel = Panel.new();
    const quiet = Quiet.new();

    const plain: Component = Component.new();
    const list: Component[] = [new Component(), plain];

    void (() => [
      list,
      <Component for={Typed} name="Ada" is={(typed) => void typed.age.toFixed()}>{null}</Component>,
      <Component for={Typed.new()} age={2}>{null}</Component>,
      <Component fallback={null} />,
      // @ts-expect-error
      <Component for={Typed} name={1}>{null}</Component>,
      // @ts-expect-error
      <Component for={Typed} nope="x">{null}</Component>,
      // @ts-expect-error
      <Component for={Typed.new()} is={() => {}}>{null}</Component>,
      <Component for={panel} label="ok">{null}</Component>,
      <Component for={quiet} fallback={<i />}>{null}</Component>,
      // @ts-expect-error
      <Component for={panel} render={() => null}>{null}</Component>,
      // @ts-expect-error
      <Component for={panel} tone="blue">{null}</Component>,
      // @ts-expect-error
      <Component for={Typed} />,
      // @ts-expect-error
      <Component for={Typed.new()} />,
      // @ts-expect-error
      <Component for={panel} />,
      // @ts-expect-error
      <Sub for={Typed} />
    ]);
  });

  it('will not add a suspense boundary', async () => {
    const gate = mockPromise();

    function Wait(): React.ReactNode {
      throw gate;
    }

    render(
      <Suspense fallback="outer">
        <Component for={Session}>
          <Wait />
        </Component>
      </Suspense>
    );

    expect(screen).toHaveText('outer');
  });
});

it('will render children as members of a given context, leaving it open', async () => {
  class Session extends Model {
    name = 'Ada';
  }

  const context = new Context({ Session });
  const Leaf = () => Session.get().name;
  const { unmount } = render(<Component for={context}><Leaf /></Component>);

  expect(screen).toHaveText('Ada');

  await act(async () => {
    context.get(Session).name = 'Grace';
  });
  expect(screen).toHaveText('Grace');

  unmount();
  expect(context.get(Session).get(null)).toBe(false);
  context.pop();
});

it('will throw when for changes to, from or between contexts', () => {
  class Session extends Model {}

  const contexts = [new Context({ Session }), new Context({ Session }), Session.new()];

  for (const [from, to] of [[0, 1], [0, 2], [2, 0]]) {
    const { rerender, unmount } = render(<Component for={contexts[from] as Context}>child</Component>);

    expect(() => rerender(<Component for={contexts[to] as Context}>child</Component>)).toThrow('cannot change to, from or between contexts');
    unmount();
  }
});

describe('owner', () => {
  it('will be owned by enclosing Component', () => {
    let outer!: Outer;
    let inner!: Inner;

    class Inner extends Component {}
    class Outer extends Component {
      render() {
        return <Inner is={(i) => void (inner = i)} />;
      }
    }

    render(<Outer is={(o) => void (outer = o)} />);

    expect(outer.get(Model, false)).toBeUndefined();
    expect(inner.get(Model)).toBe(outer);
    expect(inner.get(Component)).toBe(outer);
  });

  it('will not add hosted Component to its parent context', () => {
    let outer!: Outer;
    let inner!: Inner;

    class Inner extends Component {}
    class Outer extends Component {
      render() {
        return <Inner is={(i) => void (inner = i)} />;
      }
    }

    render(<Outer is={(o) => void (outer = o)} />);

    expect(Context.get(outer).get(Inner, false)).toBeUndefined();
    expect(Context.get(inner).parent).toBe(Context.get(outer));
  });

  it('will report and drop hosted Components', async () => {
    const owned = vi.fn();
    const dropped = vi.fn();
    let outer!: Outer;

    class Inner extends Component {}
    class Outer extends Component {
      show = true;

      render() {
        return this.show && <Inner />;
      }
    }

    render(<Outer is={(o) => void (outer = o)} />);

    outer.get(Model, (child) => {
      owned(child);
      return dropped;
    }, true);

    expect(owned).toHaveBeenCalledWith(expect.any(Inner));

    await act(async () => {
      outer.show = false;
    });

    expect(dropped).toHaveBeenCalledTimes(1);
  });

  it('will be owned by Component providing it', () => {
    let session!: Model;
    let host!: Model;

    class Session extends Model {}
    class Host extends Component {
      render() {
        return <Component for={Session} is={(s) => void (session = s)}>{null}</Component>;
      }
    }

    render(<Host is={(h) => void (host = h)} />);

    const wrapper = session.get(Model);

    expect(wrapper).toBeInstanceOf(Component);
    expect(wrapper.get(Model)).toBe(host);
  });
});

describe('props written while suspended', () => {
  class Item extends Model {
    value = {} as { id?: number };
  }

  class Box extends Component {
    value = {} as { id?: number };

    get id() {
      return this.value.id;
    }

    get copy() {
      return { ...this.value };
    }

    render() {
      return <>{this.id}{this.props.children}</>;
    }
  }

  let gate: Promise<void> | undefined;
  let renders = 0;

  function count() {
    if (++renders > 100) {
      gate = undefined;
      throw new Error('Render loop');
    }
  }

  const Gate = () => {
    count();
    if (gate) throw gate;
    return null;
  };

  class Self extends Box {
    render() {
      Gate();
      return <>{this.id}</>;
    }
  }

  const Fresh = (props: { id: number, children?: React.ReactNode }) => (
    <Box value={{ id: props.id }}>{props.children}</Box>
  );
  const Read = React.memo(() => <>{Box.get().value.id}</>);
  const ReadItem = React.memo(() => <>{Item.get().value.id}</>);
  const ReadCopy = React.memo(() => <>{Box.get().copy.id}</>);

  class Pair extends Box {
    outer = get(Box);

    get both() {
      return { ...this.outer.value, own: this.value.id };
    }
  }

  const ReadBoth = React.memo(() => {
    const { id, own } = Pair.get().both;
    return <>{id}{own}</>;
  });

  const cases = {
    'a later sibling': (id: number) => <><Box value={{ id }} /><Gate /></>,
    'an earlier sibling': (id: number) => <><Gate /><Box value={{ id }} /></>,
    'itself': (id: number) => <Self value={{ id }} />,
    'a parent passing new objects': (id: number) => <><Fresh id={id} /><Gate /></>,
    'unchanged values': () => <><Box value={{ id: 2 }} /><Gate /></>,
    'a provider around it': (id: number) => <Component for={Item} value={{ id }}><Box value={{ id }} /><Gate /></Component>,
  };

  const readers = {
    'a descendant reading a field': (id: number) => <><Box value={{ id }}><Read /></Box><Gate /></>,
    'a reader of a provided Model': (id: number) => <><Component for={Item} value={{ id }}><ReadItem /></Component><Gate /></>,
    'a reader of only a computed copy': (id: number) => <><Fresh id={id}><ReadCopy /></Fresh><Gate /></>,
    'a reader of a copy of two': (id: number) => <><Fresh id={id}><Pair value={{ id }}><ReadBoth /></Pair></Fresh><Gate /></>,
  };

  beforeEach(() => {
    gate = undefined;
    renders = 0;
  });

  async function suspend(content: (id: number) => React.ReactNode, transition: boolean, reactStrictMode = false) {
    let set!: (id: number) => void;

    const App = () => {
      const [id, setId] = React.useState(1);
      set = setId;
      return <Suspense fallback="loading">{content(id)}</Suspense>;
    };

    const view = render(<App />, { reactStrictMode });
    const wait = mockPromise<void>();

    gate = wait;

    await act(async () => transition ? React.startTransition(() => set(2)) : set(2));

    return {
      view,
      set,
      async reveal() {
        await act(async () => {
          gate = undefined;
          wait.resolve();
        });
      }
    };
  }

  describe.each([['an update', false], ['a transition', true]])('by %s', (_, transition) => {
    reactOnly.it.each([
      ...Object.entries({ ...cases, ...readers }).flatMap(([name, content]) => [[name, false, content], [name, true, content]] as const)
    ])('will settle beside %s (strict: %s)', async (_, strict, content) => {
      const { view, reveal } = await suspend(content, transition, strict);

      await reveal();

      expect(view.container.textContent).toMatch(/^2+$/);
    });
  });

  class Counter extends Box {
    clicks = 0;

    render() {
      return <>{this.id}/{this.clicks} <Read /></>;
    }
  }

  reactOnly.it('will hold readers at committed props until a transition commits', async () => {
    const didEffect = vi.fn();

    class Test extends Counter {
      new() {
        this.get(({ id }) => didEffect(id));
      }
    }

    const { view, reveal } = await suspend((id) => <><Test value={{ id }} /><Gate /></>, true);

    expect(view.container.textContent).toBe('1/0 1');

    await reveal();

    expect(view.container.textContent).toBe('2/0 2');
    expect(didEffect).toHaveBeenLastCalledWith(2);
  });

  class Search extends Component {
    text = '';
    label = '';

    render() {
      return (
        <>
          {this.label}
          <input value={this.text} onChange={(e) => (this.text = e.target.value)} />
        </>
      );
    }
  }

  async function type(input: HTMLInputElement, text: string) {
    for (const char of text)
      await act(async () => void fireEvent.change(input, { target: { value: input.value + char } }));
  }

  const search = (id: number) => (
    <><Search label={'p' + id} /><Suspense>{id > 1 && <Gate />}</Suspense></>
  );

  reactOnly.it('will take typing during a suspended transition', async () => {
    const { view, reveal } = await suspend(search, true);
    const input = view.container.querySelector('input')!;

    await type(input, 'abc');
    expect(input.value).toBe('abc');

    await reveal();
    expect(input.value).toBe('abc');
    expect(view.container.textContent).toBe('p2');
  });

  reactOnly.it('will take typing after a transition is abandoned', async () => {
    const { view, set } = await suspend(search, true);
    const input = view.container.querySelector('input')!;

    await act(async () => React.startTransition(() => set(1)));
    await type(input, 'abc');

    expect(input.value).toBe('abc');
  });

  reactOnly.it('will show props assigned after a transition is abandoned', async () => {
    let instance!: Search;

    const { view, set } = await suspend((id) => (
      <><Search is={(x) => void (instance = x)} label={'p' + id} /><Suspense>{id > 1 && <Gate />}</Suspense></>
    ), true);

    await act(async () => React.startTransition(() => set(1)));
    await act(async () => void Object.assign(instance, { props: { label: 'direct' } }));

    expect(view.container.textContent).toBe('direct');
  });

  reactOnly.it('will show its own writes during a suspended transition', async () => {
    let counter!: Counter;

    const { view } = await suspend((id) => (
      <><Counter is={(x) => void (counter = x)} value={{ id }} /><Gate /></>
    ), true);

    await act(async () => void counter.clicks++);

    expect(view.container.textContent).toContain('/1');
  });

  it('will survive a sibling which suspends', async () => {
    let box!: Box;
    const same = <Box is={(x) => void (box = x)} />;

    await suspend(() => <>{same}<Gate /></>, false);

    expect(box.get(null)).toBe(false);
  });
});

describe('host JSX types', () => {
  it('will not accept a call to what React would provide', () => {
    class Test extends Component {
      write() {
        // @ts-expect-error
        this.setState({});
      }

      update() {
        // @ts-expect-error
        this.forceUpdate();
      }
    }

    const test = Test.new();

    expect(() => test.write()).toThrow('setState is not a function');
    expect(() => test.update()).toThrow('forceUpdate is not a function');
  });

  it('will let a class define its own', () => {
    class Address extends Component {
      region = '';

      setState(region: string) {
        this.region = region;
      }
    }

    const address = Address.new();

    address.setState('FL');
    expect(address.region).toBe('FL');
  });
});

describe('field named refs', () => {
  it('will keep refs to its fields', async () => {
    class Form extends Component {
      name = '';
      refs = ref(this);

      render() {
        return <i ref={(element) => void (element && this.refs.name(element.tagName))}>{this.name}</i>;
      }
    }

    const { container } = render(<Form />);

    await act(flushMicrotasks);
    expect(container.textContent).toBe('I');
  });

  it('will keep an assigned one', () => {
    let form!: Form;

    class Form extends Component {
      declare refs: ref.Proxy<this>;
      name = '';

      constructor(...args: any[]) {
        super(...args);
        this.refs = ref(this);
      }
    }

    render(<Form is={(is) => void (form = is)} />);
    form.refs.name('Ada');

    expect(form.name).toBe('Ada');
  });
});

reactOnly.describe('abandoned render', () => {
  const live = new Set<Model>();

  class Test extends Component {
    new() {
      live.add(this);
      return () => live.delete(this);
    }
  }

  class Provided extends Model {
    new() {
      live.add(this);
      return () => live.delete(this);
    }
  }

  beforeEach(() => live.clear());

  it('will destroy attempts superseded by a commit', async () => {
    const { Wait, resolve } = suspender();

    render(
      <Suspense fallback={null}>
        <Test />
        <Wait />
      </Suspense>
    );

    await act(async () => resolve());
    await act(collect);

    expect(live.size).toBe(1);
  });

  it('will not run effects of an attempt superseded by a commit', async () => {
    const { Wait, resolve } = suspender();
    const effect = vi.fn();
    const constructed = vi.fn();

    class Effects extends Component {
      protected new() {
        constructed();
        this.get(effect);
      }
    }

    render(
      <Suspense fallback={null}>
        <Effects />
        <Wait />
      </Suspense>
    );

    await act(async () => resolve());
    await act(collect);

    expect(constructed.mock.calls.length).toBeGreaterThan(1);
    expect(effect).toBeCalledTimes(1);
  });

  it('will destroy a dropped transition render', async () => {
    const { Wait } = suspender();
    let show!: (shown: boolean) => void;

    const App = () => {
      const [shown, setShown] = React.useState(false);
      show = setShown;

      return (
        <Suspense fallback={null}>
          {shown && <><Test /><Wait /></>}
        </Suspense>
      );
    };

    render(<App />);

    await act(async () => React.startTransition(() => show(true)));
    await act(async () => React.startTransition(() => show(false)));
    await act(collect);

    expect(live.size).toBe(0);
  });

  react19.it('will keep an instance hidden by Activity', async () => {
    const element = render(
      <React.Activity mode="hidden">
        <Test />
      </React.Activity>
    );

    await act(collect);
    expect(live.size).toBe(1);

    element.rerender(
      <React.Activity mode="visible">
        <Test />
      </React.Activity>
    );

    await act(collect);
    expect(live.size).toBe(1);
  });

  it('will destroy a first mount removed while suspended', async () => {
    const { Wait } = suspender();
    const element = render(
      <Suspense fallback={null}>
        <Test />
        <Wait />
      </Suspense>
    );

    element.rerender(null);
    await act(collect);

    expect(live.size).toBe(0);
  });

  it('will destroy states provided by an abandoned render', async () => {
    const { Wait } = suspender();
    const element = render(
      <Suspense fallback={null}>
        <Component for={Provided}>
          <Wait />
        </Component>
      </Suspense>
    );

    element.rerender(null);
    await act(collect);

    expect(live.size).toBe(0);
  });

  it('will not stay subscribed from an abandoned subcomponent render', async () => {
    async function subscribed(ready: boolean) {
      const wait = mockPromise();
      let test!: Model;

      class Reader extends Component {
        value = 1;

        Value() {
          const { value } = this;

          if (!ready) throw wait;

          return <>{value}</>;
        }

        render() {
          test = this.is;
          return <this.Value />;
        }
      }

      const element = render(<Reader />);

      await act(async () => {
        ready = true;
        wait.resolve();
      });
      await act(collect);

      expect(element.container.textContent).toBe('1');

      return observer(test)!.listeners.size;
    }

    expect(await subscribed(false)).toBe(await subscribed(true));
  });
});

describe('router Redirect', () => {
  let error: { mock: { calls: unknown[][] }; mockRestore(): void; mockClear(): void };

  beforeEach(() => {
    error = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    const logged = reported(error.mock.calls).map((call) => call[1]);
    error.mockRestore();
    expect(logged.every((e) => e instanceof Redirect)).toBe(true);
  });

  function held() {
    const gate = mockPromise<void>();
    let open = false;

    gate.then(() => (open = true));

    const Page = () => {
      if (!open) throw gate;
      throw new Redirect('/login');
    };

    return { gate, Page };
  }

  function counted() {
    const caught = vi.fn();

    class Guard extends Route {
      catch(error: Error) {
        caught(error);
        return super.catch(error);
      }
    }

    return { caught, Guard };
  }

  async function mount(path: string, routes: React.ReactNode, reactStrictMode = false) {
    const router = Router.new();
    router.path = path;
    const view = render(<Component for={router}>{routes}</Component>, { reactStrictMode });
    await act(flushMicrotasks);
    return { router, view };
  }

  it('will navigate when thrown while rendering', async () => {
    const { router, view } = await mount('/legacy', <>
      <Route to="/legacy" as={() => { throw new Redirect('/new'); }} />
      <Route to="/new" as={() => <h1>new</h1>} />
    </>);

    expect(router.path).toBe('/new');
    expect(view).toHaveText('new');
  });

  it('will navigate when thrown from new()', async () => {
    class Legacy extends Component {
      protected new() {
        throw new Redirect('/new');
      }
    }

    const { router, view } = await mount('/legacy', <>
      <Route to="/legacy" as={Legacy} />
      <Route to="/new" as={() => <h1>new</h1>} />
    </>);

    expect(router.path).toBe('/new');
    expect(view).toHaveText('new');
  });

  it('will navigate when async new() rejects', async () => {
    class Legacy extends Component {
      protected async new() {
        await null;
        throw new Redirect('/new');
      }
    }

    const { router, view } = await mount('/legacy', <>
      <Route to="/legacy" as={Legacy} />
      <Route to="/new" as={() => <h1>new</h1>} />
    </>);

    expect(router.path).toBe('/new');
    expect(view).toHaveText('new');
  });

  async function suspended() {
    const { gate, Page } = held();
    const { router, view } = await mount('/', <>
      <Route to="/" as={() => <h1>home</h1>} />
      <Route to="/me" as={Page} />
      <Route to="/login" as={() => <h1>login</h1>} />
    </>);

    await act(async () => router.go('/me'));

    return { gate, router, view };
  }

  preactDiffers('will hold the screen while the page decides', async () => {
    const { view } = await suspended();

    expect(view).toHaveText('home');
  });

  preactDiffers('will hold the screen through a render-time redirect', async () => {
    const { gate, Page } = held();
    const target = mockPromise<void>();
    let ready = false;
    target.then(() => (ready = true));

    const Login = () => {
      if (!ready) throw target;
      return <h1>login</h1>;
    };

    const routes = <>
      <Route to="/" as={() => <h1>home</h1>} />
      <Route to="/me" as={Page} />
      <Route to="/login" as={Login} />
    </>;
    const { router, view } = await mount('/', routes);

    await act(async () => router.go('/me'));
    await act(async () => gate.resolve());
    await act(flushMicrotasks);
    expect(router.path).toBe('/login');
    expect(view).toHaveText('home');

    view.rerender(<Component for={router}>{routes}</Component>);
    expect(view).toHaveText('home');

    await act(async () => target.resolve());
    expect(view).toHaveText('login');
  });

  preactDiffers('will hold the screen through an immediate redirect under StrictMode', async () => {
    const target = mockPromise<void>();
    const { caught, Guard } = counted();
    let ready = false;

    target.then(() => (ready = true));

    const Login = () => {
      if (!ready) throw target;
      return <h1>login</h1>;
    };

    const { router, view } = await mount('/', <>
      <Route to="/" as={() => <h1>home</h1>} />
      <Guard to="/me" as={() => { throw new Redirect('/login'); }} />
      <Route to="/login" as={Login} />
    </>, true);

    await act(async () => router.go('/me'));
    await act(flushMicrotasks);
    expect(router.path).toBe('/login');
    expect(view).toHaveText('home');
    expect(caught).toHaveBeenCalledTimes(1);

    await act(async () => target.resolve());
    expect(view).toHaveText('login');
  });

  preactDiffers('will follow one Redirect thrown on separate visits', async () => {
    const redirect = new Redirect('/login');
    const { caught, Guard } = counted();
    const { router, view } = await mount('/', <>
      <Route to="/" as={() => <h1>home</h1>} />
      <Guard to="/me" as={() => { throw redirect; }} />
      <Route to="/login" as={() => <h1>login</h1>} />
    </>);

    for (let visit = 0; visit < 2; visit++) {
      await act(async () => router.go('/me'));
      await act(flushMicrotasks);
      expect(router.path).toBe('/login');
      expect(view).toHaveText('login');
      expect(caught).toHaveBeenCalledTimes(visit + 1);

      await act(async () => router.go('/'));
      expect(view).toHaveText('home');
    }
  });

  preactDiffers('will catch a redirect re-thrown while held once', async () => {
    const redirect = new Redirect('/login');
    const gate = mockPromise<void>();
    const caught = vi.fn();

    class Guard extends Route {
      async catch(error: Error) {
        caught(error);
        await gate;
        return super.catch(error);
      }
    }

    const routes = <>
      <Route to="/" as={() => <h1>home</h1>} />
      <Guard to="/me" as={() => { throw redirect; }} />
      <Route to="/login" as={() => <h1>login</h1>} />
    </>;
    const { router, view } = await mount('/', routes);

    await act(async () => router.go('/me'));
    await act(flushMicrotasks);
    expect(view).toHaveText('home');

    await act(async () => {
      React.startTransition(() => view.rerender(<Component for={router}>{routes}</Component>));
    });
    await act(async () => gate.resolve());
    await act(flushMicrotasks);
    expect(caught).toHaveBeenCalledTimes(1);
    expect(view).toHaveText('login');
  });

  reactOnly.it('will show the fallback for a render-time redirect without transitions', async () => {
    const { startTransition } = React;
    const target = mockPromise<void>();
    let ready = false;
    target.then(() => (ready = true));

    const Login = () => {
      if (!ready) throw target;
      return <h1>login</h1>;
    };

    const { router, view } = await mount('/', <>
      <Route to="/" as={() => <h1>home</h1>} fallback={<p>loading</p>} />
      <Route to="/me" as={() => { throw new Redirect('/login'); }} fallback={<p>loading</p>} />
      <Route to="/login" as={Login} />
    </>);

    try {
      Object.assign(React, { startTransition: undefined });
      await act(async () => router.go('/me'));
      await act(flushMicrotasks);
    } finally {
      Object.assign(React, { startTransition });
    }

    expect(router.path).toBe('/login');
    expect(view).toHaveText('loading');
  });

  it('will push from a navigation the page suspended', async () => {
    const { gate, router, view } = await suspended();

    await act(async () => gate.resolve());
    await act(flushMicrotasks);
    expect(router.path).toBe('/login');
    expect(view).toHaveText('login');

    await act(async () => router.back());
    expect(router.path).toBe('/');
  });

  it('will not navigate from a tree abandoned mid-hold', async () => {
    const { gate, Page } = held();
    const { router, view } = await mount('/', <>
      <Route to="/" as={() => <h1>home</h1>} />
      <Route to="/me" as={Page} />
      <Route to="/about" as={() => <h1>about</h1>} />
      <Route to="/login" as={() => <h1>login</h1>} />
    </>);

    await act(async () => router.go('/me'));
    await act(async () => router.go('/about'));
    await act(async () => gate.resolve());
    await act(flushMicrotasks);

    expect(router.path).toBe('/about');
    expect(view).toHaveText('about');
  });

  it('will pass other errors to the next boundary', async () => {
    const failure = new Error('broken');
    const caught: Error[] = [];
    const router = Router.new();

    render(
      <Component catch={(e) => { caught.push(e); return new Promise(() => {}); }}>
        <Component for={router}>
          <Route to="/" as={() => { throw failure; }} />
        </Component>
      </Component>
    );
    await act(flushMicrotasks);
    await act(flushMicrotasks);

    expect(caught).toEqual([failure]);
    expect(reported(error.mock.calls).every((call) => call[1] === failure)).toBe(true);
    error.mockClear();
  });

  it('will not render a guarded scope\'s page when its async redirect rejects in-app', async () => {
    const gate = mockPromise<string | void>();
    const failure = new Error('refused');
    const page = vi.fn(() => <h1>secret</h1>);
    const caught: Error[] = [];
    const router = Router.new();

    class App extends Route {
      catch(error: Error) {
        caught.push(error);
        this.fallback = <span>refused</span>;
        return new Promise<void>(() => {});
      }
    }

    const view = render(
      <Component for={router}>
        <App>
          <Route to="" as={() => <h1>home</h1>} />
          <Route to="admin" redirect={() => gate}>
            <Route as={page} />
          </Route>
        </App>
      </Component>
    );
    await act(flushMicrotasks);

    await act(async () => router.go('/admin'));
    await act(async () => {
      gate.reject(failure);
      await gate.catch(() => {});
    });
    await act(flushMicrotasks);

    expect(caught).toEqual([failure]);
    expect(view).toHaveText('refused');
    expect(page).not.toHaveBeenCalled();
    error.mockClear();
  });

  it('will render a guarded scope\'s page only once its async redirect allows it', async () => {
    const gate = mockPromise<void>();
    const page = vi.fn(() => <h1>secret</h1>);
    const router = Router.new();

    const view = render(
      <Component for={router}>
        <Route to="/" as={() => <h1>home</h1>} />
        <Route to="/admin" redirect={() => gate}>
          <Route as={page} />
        </Route>
      </Component>
    );
    await act(flushMicrotasks);

    await act(async () => router.go('/admin'));
    expect(page).not.toHaveBeenCalled();

    await act(async () => gate.resolve());
    await act(flushMicrotasks);

    expect(view).toHaveText('secret');
  });

  it.fails('will not render a page again while its guard decides on new params', async () => {
    const gate = mockPromise<void>();
    const router = Router.new();
    const seen: string[] = [];
    let update!: (n: number) => void;

    const Body = () => {
      update = React.useState(0)[1];
      return <Route as={() => { seen.push(router.path); return null; }} />;
    };

    router.path = '/user/1';
    render(
      <Component for={router}>
        <Route to="/user/:id" redirect={() => router.path == '/user/2' ? gate : undefined}>
          <Body />
        </Route>
      </Component>
    );
    await act(flushMicrotasks);
    await act(async () => router.go('/user/2'));
    await act(async () => update(1));

    expect(seen).not.toContain('/user/2');
  });

  it('will navigate under StrictMode', async () => {
    const router = Router.new();
    router.path = '/legacy';
    const view = render(
      <React.StrictMode>
        <Component for={router}>
          <Route to="/legacy" as={() => { throw new Redirect('/new'); }} />
          <Route to="/new" as={() => <h1>new</h1>} />
        </Component>
      </React.StrictMode>
    );
    await act(flushMicrotasks);

    expect(router.path).toBe('/new');
    expect(view).toHaveText('new');
  });
});
