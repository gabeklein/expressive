import { describe, expect, it, vi } from 'vitest';

import { Component, has, Model, pending, set } from '@expressive/mvc';

import { Portal } from '../node/vnode';
import { attached, flushMicrotasks, html, lazy, mockPromise, mount, place, render, track, until } from '../../test.setup';

describe('suspense and recovery', () => {
  it('will show a Component fallback until a loaded view resolves', async () => {
    const [Lazy, loaded] = lazy<{ default: () => Component.Node }>();

    class App extends Component {
      fallback = <i>loading</i>;

      render() {
        return <Lazy />;
      }
    }

    const root = place(<App />);
    expect(root.textContent).toBe('loading');

    loaded.resolve({ default: () => <strong>ready</strong> });
    await flushMicrotasks();
    expect(root.textContent).toBe('ready');
  });

  it('will pass suspension from a catch boundary without a fallback to one with', async () => {
    const [Lazy, loaded] = lazy<{ default: () => Component.Node }>();
    const root = place(
      <Component fallback={<i>loading</i>}>
        <Component fallback={false} catch={() => {}}>
          <b>beside</b>
          <Lazy />
        </Component>
      </Component>
    );
    expect(root.textContent).toBe('loading');

    loaded.resolve({ default: () => <strong>ready</strong> });
    await flushMicrotasks();
    expect(root.textContent).toBe('besideready');
  });

  it('will show what a catch draws over content an outer boundary waits on', async () => {
    const pending = mockPromise<void>();
    const retry = mockPromise<void>();
    let loaded = false;

    function Wait() {
      if (!loaded) throw pending;
      return <b>ready</b>;
    }

    class Page extends Component {
      broken = false;
      fallback: Component.Node = false;

      catch(error: Error) {
        this.fallback = <b>{error.message}</b>;
        return retry;
      }

      render() {
        if (this.broken) throw new Error('refused');
        return <Wait />;
      }
    }

    let page!: Page;
    const root = place(
      <Component fallback={<i>loading</i>}>
        <Page is={(is) => void (page = is)} />
      </Component>
    );

    expect(root.textContent).toBe('loading');

    page.broken = true;
    await flushMicrotasks();
    expect(root.textContent).toBe('refused');

    page.fallback = false;
    page.broken = false;
    retry.resolve();
    await flushMicrotasks();
    expect(root.textContent).toBe('loading');

    loaded = true;
    pending.resolve();
    await flushMicrotasks();
    expect(root.textContent).toBe('ready');
  });

  it('will show what a catch draws over content the outer boundary once recovered', async () => {
    const pending = mockPromise<void>();

    class Flag extends Model {
      stage: 'fail' | 'show' | 'wait' = 'fail';
    }

    function Leaf() {
      const { stage } = Flag.get();
      if (stage == 'fail') throw new Error('leaf');
      if (stage == 'wait') throw pending;
      return <b>leaf</b>;
    }

    class Page extends Component {
      broken = false;
      fallback: Component.Node = false;

      catch(error: Error) {
        if (error.message == 'leaf') return Promise.reject(error);
        this.fallback = <b>{error.message}</b>;
        return new Promise<void>(() => {});
      }

      render() {
        if (this.broken) throw new Error('refused');
        return <Leaf />;
      }
    }

    class App extends Component {
      flag = new Flag();
      page!: Page;
      fallback = <i>loading</i>;

      catch() {
        this.flag.stage = 'show';
      }

      render() {
        return <Page is={(is) => void (this.page = is)} />;
      }
    }

    let app!: App;
    const root = place(<App is={(is) => void (app = is)} />);

    await flushMicrotasks();
    expect(root.textContent).toBe('leaf');

    app.flag.stage = 'wait';
    await flushMicrotasks();
    expect(root.textContent).toBe('loading');

    app.page.broken = true;
    await flushMicrotasks();
    expect(root.textContent).toBe('refused');
  });

  it('will show an error a boundary escalates while content in it is suspended', async () => {
    const pending = mockPromise<void>();
    const Wait = () => { throw pending; };

    class Page extends Component {
      broken = false;
      fallback: Component.Node = <i>page</i>;
      catch = () => Promise.reject(new Error('escalated'));

      render() {
        if (this.broken) throw new Error('refused');
        return <Wait />;
      }
    }

    class Middle extends Component {
      fallback: Component.Node = <i>middle</i>;
      page!: Page;

      catch(error: Error) {
        this.fallback = <b>{error.message}</b>;
        return new Promise<void>(() => {});
      }

      render() {
        return <Page is={(is) => void (this.page = is)} />;
      }
    }

    let middle!: Middle;
    const root = place(<Middle is={(is) => void (middle = is)} />);
    expect(root.textContent).toBe('page');

    middle.page.broken = true;
    await flushMicrotasks();
    expect(root.textContent).toBe('escalated');
  });

  it('will keep an error shown whose retry failed while content beside it loads', async () => {
    const pending = mockPromise<void>();
    const beside = mockPromise<void>();
    let loaded = false;

    const Wait = () => { throw pending; };

    class Flag extends Model {
      broken = false;
      loading = false;
    }

    function Beside() {
      if (Flag.get().loading && !loaded) throw beside;
      return <b>beside</b>;
    }

    class Page extends Component {
      fallback: Component.Node = <i>page</i>;
      catch = (error: Error) => Promise.reject(error);

      render() {
        if (this.get(Flag).broken) throw new Error('refused');
        return <Wait />;
      }
    }

    class Middle extends Component {
      flag = new Flag();
      fallback: Component.Node = <i>middle</i>;

      catch(error: Error) {
        this.fallback = <b>{error.message}</b>;
      }

      render() {
        return <><Page /><Component fallback={<i>wait</i>}><Beside /></Component></>;
      }
    }

    let middle!: Middle;
    const root = place(<Middle is={(is) => void (middle = is)} />);

    middle.flag.broken = true;
    await flushMicrotasks();
    await flushMicrotasks();
    expect(root.textContent).toBe('refused');

    middle.flag.loading = true;
    await flushMicrotasks();
    loaded = true;
    beside.resolve();
    await flushMicrotasks();
    expect(root.textContent).toBe('refused');
  });

  it('will keep an outer fallback over a catch that draws nothing, until one draws', async () => {
    const pending = mockPromise<void>();
    const Wait = () => { throw pending; };

    class Flag extends Model {
      first = false;
      second = false;
    }

    const Fail = ({ on }: { on: 'first' | 'second' }) => {
      if (Flag.get()[on]) throw new Error(on);
      return null;
    };

    class Page extends Component {
      flag = new Flag();
      fallback: Component.Node = false;

      catch(error: Error) {
        if (error.message == 'second') this.fallback = <b>second</b>;
        return new Promise<void>(() => {});
      }

      render() {
        return <><Wait /><Fail on="first" /><Fail on="second" /></>;
      }
    }

    let page!: Page;
    const root = place(
      <Component fallback={<i>loading</i>}>
        <Page is={(is) => void (page = is)} />
      </Component>
    );

    page.flag.first = true;
    await flushMicrotasks();
    expect(root.textContent).toBe('loading');

    page.flag.second = true;
    await flushMicrotasks();
    expect(root.textContent).toBe('second');
  });

  it('will load a failed load again when catch resolves', async () => {
    let attempt = 0;
    let retry!: () => void;
    const caught: string[] = [];
    const Lazy = () =>
      ++attempt == 1
        ? Promise.reject(new Error('chunk'))
        : Promise.resolve(() => <b>ready</b>);

    class Page extends Component {
      fallback = <i>wait</i>;

      catch(error: Error) {
        caught.push(error.message);
        return new Promise<void>((resolve) => (retry = resolve));
      }

      render() {
        return <Lazy />;
      }
    }

    const root = place(<Page />);

    await flushMicrotasks();
    expect(caught).toEqual(['chunk']);
    expect(root.textContent).toBe('wait');

    retry();
    await flushMicrotasks();
    await flushMicrotasks();

    expect(attempt).toBe(2);
    expect(caught).toEqual(['chunk']);
    expect(root.textContent).toBe('ready');
  });

  it('will report a failed load without a catch, not reject unhandled', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Lazy = () => Promise.reject(new Error('chunk'));
    place(<Component fallback={<i>wait</i>}><Lazy /></Component>);

    await flushMicrotasks();
    await flushMicrotasks();

    expect(error.mock.calls.flat().some((x) => String(x).includes('chunk'))).toBe(true);
    error.mockRestore();
  });

  it.each([
    ['Component for', { for: class Session extends Model {} }],
    ['bare Component', {}]
  ])('will let %s own a loader fallback', async (_, props) => {
    const [Lazy, loaded] = lazy();
    const root = place(<Component {...(props as {})} fallback={<i>waiting</i>}><Lazy /></Component>);
    expect(root.textContent).toBe('waiting');

    loaded.resolve(() => <span>done</span>);
    await flushMicrotasks();
    expect(root.textContent).toBe('done');
  });

  it('will replace a whole boundary with one fallback', async () => {
    const first = mockPromise<() => Component.Node>();
    const second = mockPromise<() => Component.Node>();
    const First = () => first;
    const Second = () => second;

    class App extends Component {
      fallback = <i>loading</i>;

      render() {
        return (
          <div>
            <h1>title</h1>
            <First />
            <Second />
          </div>
        );
      }
    }

    const root = place(<App />);
    expect(root.textContent).toBe('loading');

    first.resolve(() => <span>first</span>);
    await flushMicrotasks();
    expect(root.textContent).toBe('loading');

    second.resolve(() => <span>second</span>);
    await flushMicrotasks();
    expect(root.textContent).toBe('titlefirstsecond');
  });

  it('will keep hidden content live until it reveals', async () => {
    const [Lazy, loaded] = lazy();

    class Label extends Model {
      text = 'before';
    }

    function Text() {
      return <b>{Label.get().text}</b>;
    }

    class App extends Component {
      label = new Label();
      fallback = <i>loading</i>;

      render() {
        return <><Text /><Lazy /></>;
      }
    }

    const [app, root] = mount(App);
    expect(root.textContent).toBe('loading');

    app.label.text = 'after';
    await flushMicrotasks();
    expect(root.textContent).toBe('loading');

    loaded.resolve(() => <span>!</span>);
    await flushMicrotasks();
    expect(root.textContent).toBe('after!');
  });

  it('will reveal a boundary when its suspended content unmounts', async () => {
    const [Lazy] = lazy();

    function Spinner() {
      return <i>loading</i>;
    }

    class App extends Component {
      show = true;
      fallback = <Spinner />;

      render() {
        return <><p>ready</p>{this.show && <Lazy />}</>;
      }
    }

    const [app, root] = mount(App);
    expect(root.textContent).toBe('loading');

    app.show = false;
    await flushMicrotasks();
    expect(root.textContent).toBe('ready');
  });

  it('will drop a suspended boundary removed by its parent', async () => {
    const [Lazy, loaded] = lazy();

    class Inner extends Component {
      fallback = <i>loading</i>;

      render() {
        return <Lazy />;
      }
    }

    class Outer extends Component {
      show = true;
      fallback = false as const;

      render() {
        return <><p>outer</p>{this.show && <Inner />}</>;
      }
    }

    const [outer, root] = mount(Outer);
    expect(root.textContent).toBe('outerloading');

    outer.show = false;
    await flushMicrotasks();
    expect(root.textContent).toBe('outer');

    loaded.resolve(() => <b>late</b>);
    await flushMicrotasks();
    expect(root.textContent).toBe('outer');
  });

  it('will retry a transition which suspends from empty content', async () => {
    const [Lazy, loaded] = lazy();

    class Flag extends Model {
      on = false;
    }

    function Maybe() {
      return Flag.get().on ? <Lazy /> : null;
    }

    class App extends Component {
      flag = new Flag();
      fallback = <i>loading</i>;

      render() {
        return <><p>stay</p><Maybe /></>;
      }
    }

    const [app, root] = mount(App);

    const settled = track(pending(() => (app.flag.on = true)));
    await until(() => expect(Lazy).toHaveBeenCalled());
    expect(root.textContent).toBe('stay');
    expect(settled()).toBe(false);

    loaded.resolve(() => <b>lazy</b>);
    await flushMicrotasks();
    await flushMicrotasks();
    expect(root.textContent).toBe('staylazy');
    expect(settled()).toBe(true);
  });

  it('will settle once every wrapper a transition updates has loaded', async () => {
    const [First, first] = lazy();
    const [Second, second] = lazy();

    const Frame = ({ children }: { children?: Component.Node }) => <section>{children}</section>;

    class App extends Component {
      on = false;
      fallback = <i>loading</i>;

      render() {
        return (
          <>
            <Frame>{this.on ? <First key="new" /> : <p>one</p>}</Frame>
            <Frame>{this.on ? <Second key="new" /> : <p>two</p>}</Frame>
          </>
        );
      }
    }

    const [app, root] = mount(App);
    const settled = track(pending(() => (app.on = true)));

    await until(() => expect(Second).toHaveBeenCalled());
    await flushMicrotasks();
    expect(root.textContent).toBe('onetwo');
    expect(settled()).toBe(false);

    first.resolve(() => <b>1</b>);
    await until(() => expect(root.textContent).toBe('1two'));
    expect(settled()).toBe(false);

    second.resolve(() => <b>2</b>);
    await until(() => expect(root.textContent).toBe('12'));
    await until(() => expect(settled()).toBe(true));
  });

  describe('a transition revealing a Model that loads', () => {
    let root: HTMLElement;
    let lives: string[];

    function setup() {
      const loaded = mockPromise<string>();
      lives = [];

      class Data extends Model {
        value = set(() => loaded);

        protected new() {
          lives.push('new');
          return () => lives.push('gone');
        }
      }

      return { loaded, lives, Data };
    }

    async function reveal(Child: () => Component.Node, wrap = false) {
      class App extends Component {
        open = false;
        fallback = <i>loading</i>;

        render() {
          if (!this.open) return <p>closed</p>;
          return wrap ? <section><h2>title</h2><Child /></section> : <Child />;
        }
      }

      const [app, main] = mount(App);
      root = main;
      pending(() => (app.open = true));
      await until(() => expect(lives).toContain('new'));

      return root;
    }

    it('will keep a Component owning it and commit once it loads', async () => {
      const { loaded, lives, Data } = setup();

      class Panel extends Component {
        data = new Data();

        protected new() {
          this.get(() => void lives.push(`panel effect: ${root.textContent}`));
        }

        render() {
          return <b>{this.data.value}</b>;
        }
      }

      const root = await reveal(() => <Panel />);

      expect(root.textContent).toBe('closed');

      loaded.resolve('ready');
      await until(() => expect(root.textContent).toBe('ready'));

      await until(() => expect(lives).toEqual(['new', 'panel effect: ready']));
    });

    it('will hold new markup around it off the page until it loads', async () => {
      const { loaded, lives, Data } = setup();

      class Panel extends Component {
        data = new Data();

        protected new() {
          this.get(() => void lives.push(`panel effect: ${root.textContent}`));
        }

        render() {
          return <b>{this.data.value}</b>;
        }
      }

      const root = await reveal(() => <Panel />, true);

      expect(root.textContent).toBe('closed');
      expect(root.querySelector('section')).toBeNull();

      loaded.resolve('ready');
      await until(() => expect(html(root)).toBe('<section><h2>title</h2><b>ready</b></section>'));

      await until(() => expect(lives).toEqual(['new', 'panel effect: titleready']));
    });
  });

  it('will hold the current content while new siblings wait on one that loads', async () => {
    const [Lazy, loaded] = lazy();
    const mounted: string[] = [];

    class Tab extends Component {
      protected new() {
        this.get(() => void mounted.push(root.textContent!));
      }

      render() {
        return <b>new</b>;
      }
    }

    class App extends Component {
      next = false;
      fallback = <i>loading</i>;

      render() {
        return this.next ? <><Tab /><Lazy /><u>tail</u></> : <><p>current</p></>;
      }
    }

    const [app, root] = mount(App);

    pending(() => (app.next = true));
    await until(() => expect(Lazy).toHaveBeenCalled());

    expect(html(root)).toBe('<p>current</p>');
    expect(mounted).toEqual([]);

    loaded.resolve(() => <s>lazy</s>);
    await until(() => expect(html(root)).toBe('<b>new</b><s>lazy</s><u>tail</u>'));

    await until(() => expect(mounted).toEqual(['newlazytail']));
  });

  it('will show content a transition updates in place while new content it adds is held', async () => {
    const [Lazy, loaded] = lazy();

    class App extends Component {
      count = 1;
      fallback = <i>loading</i>;

      render() {
        return <><b>count {this.count}</b>{this.count > 1 && <Lazy />}</>;
      }
    }

    const [app, root] = mount(App);

    pending(() => (app.count = 2));
    await until(() => expect(root.textContent).toBe('count 2'));

    loaded.resolve(() => <s>lazy</s>);
    await until(() => expect(root.textContent).toBe('count 2lazy'));
  });

  it('will not mount new content a failing transition discards', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const mounted = vi.fn();

    class Tab extends Component {
      mount = mounted;

      render() {
        return <b>tab</b>;
      }
    }

    const Boom = (): Component.Node => {
      throw new Error('boom');
    };

    class Panel extends Component {
      render() {
        return <><Tab /><Boom /></>;
      }
    }

    class App extends Component {
      open = false;

      render() {
        return this.open ? <Panel /> : <p>closed</p>;
      }
    }

    const [app, root] = mount(App);

    pending(() => (app.open = true));
    await until(() => expect(error).toHaveBeenCalledWith(new Error('boom')));

    expect(root.textContent).toBe('closed');
    expect(mounted).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('will hold a sibling swap until the incoming scope renders', async () => {
    const gate = mockPromise<void>();
    let open = false;
    gate.then(() => (open = true));

    class Nav extends Model {
      page = 'a';
    }

    function A() {
      return Nav.get().page == 'a' ? <p>A</p> : null;
    }

    const B = vi.fn((): Component.Node => {
      if (Nav.get().page != 'b') return null;
      if (!open) throw gate;
      return <p>B</p>;
    });

    class App extends Component {
      nav = new Nav();
      fallback = <i>loading</i>;

      render() {
        return <div><A /><B /></div>;
      }
    }

    const [app, root] = mount(App);

    const settled = track(pending(() => (app.nav.page = 'b')));
    await until(() => expect(B).toHaveBeenCalledTimes(2));
    expect(root.textContent).toBe('A');
    expect(settled()).toBe(false);

    gate.resolve();
    await until(() => {
      expect(root.textContent).toBe('B');
      expect(settled()).toBe(true);
    });
  });

  it('will hold a sibling swap when the incoming scope suspends below its render', async () => {
    const [Lazy, loaded] = lazy();

    class Nav extends Model {
      page = 'a';
    }

    function A() {
      return Nav.get().page == 'a' ? <p>A</p> : null;
    }

    function B() {
      return Nav.get().page == 'b' ? <><h2>B</h2><Lazy /></> : null;
    }

    class App extends Component {
      nav = new Nav();
      fallback = <i>loading</i>;

      render() {
        return <div><A /><B /></div>;
      }
    }

    const [app, root] = mount(App);
    const shown: string[] = [];

    new MutationObserver((records) => {
      for (const { addedNodes } of records) addedNodes.forEach((node) => shown.push(node.nodeName));
    }).observe(root, { childList: true, subtree: true });

    pending(() => (app.nav.page = 'b'));
    await until(() => expect(Lazy).toHaveBeenCalled());
    await Promise.resolve();
    expect(shown).toEqual([]);
    expect(root.textContent).toBe('A');

    loaded.resolve(() => <b>lazy</b>);
    await until(() => expect(root.textContent).toBe('Blazy'));
  });

  it('will hold a sibling swap until content which suspends again has rendered', async () => {
    const [Lazy, loaded] = lazy();
    let data: Promise<void> | undefined;
    let open!: () => void;

    data = new Promise<void>((resolve) => (open = resolve)).then(() => void (data = undefined));

    class Nav extends Model {
      page = 'a';
    }

    class Page extends Component {
      fallback = false;

      render() {
        if (data) throw data;
        return <b>data</b>;
      }
    }

    function A() {
      return Nav.get().page == 'a' ? <p>A</p> : null;
    }

    function B() {
      return Nav.get().page == 'b' ? <Outer><Inner><Lazy /></Inner></Outer> : null;
    }

    class Outer extends Component {}
    class Inner extends Component {}

    class App extends Component {
      nav = new Nav();
      fallback = <i>loading</i>;

      render() {
        return <div><A /><B /></div>;
      }
    }

    const [app, root] = mount(App);
    const done = vi.fn();

    pending(() => (app.nav.page = 'b')).then(done);
    await until(() => expect(Lazy).toHaveBeenCalled());

    loaded.resolve(() => <Page />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(root.textContent).toBe('A');
    expect(done).not.toHaveBeenCalled();

    open();
    await until(() => expect(root.textContent).toBe('data'));
    await until(() => expect(done).toHaveBeenCalled());
  });

  it('will show the fallback of content which suspends again once loaded', async () => {
    const [Lazy, loaded] = lazy();
    let open!: () => void;
    let data: Promise<void> | undefined = new Promise<void>((resolve) => (open = resolve)).then(() => void (data = undefined));

    const Waits = () => {
      if (data) throw data;
      return <b>data</b>;
    };

    class Shell extends Component {
      fallback = <i>loading</i>;
    }

    class App extends Component {
      page = 'a';

      render() {
        return this.page == 'a' ? <p>A</p> : <Shell><Lazy /></Shell>;
      }
    }

    const [app, root] = mount(App);

    pending(() => (app.page = 'b'));
    await until(() => expect(Lazy).toHaveBeenCalled());
    expect(root.textContent).toBe('A');

    loaded.resolve(() => <Waits />);
    await until(() => expect(root.textContent).toBe('loading'));

    open();
    await until(() => expect(root.textContent).toBe('data'));
  });

  it('will replace content still waiting off the page with another element', async () => {
    const [Lazy] = lazy();

    class Outer extends Component {}

    class App extends Component {
      page = 'a';
      fallback = <i>loading</i>;

      render() {
        const { page } = this;
        return page == 'a' ? <p>A</p> : page == 'b' ? <Outer><Lazy /></Outer> : <b>C</b>;
      }
    }

    const [app, root] = mount(App);

    pending(() => (app.page = 'b'));
    await until(() => expect(Lazy).toHaveBeenCalled());
    expect(root.textContent).toBe('A');

    pending(() => (app.page = 'c'));
    await until(() => expect(root.textContent).toBe('C'));
  });

  it('will hold a sibling swap under a shell reading the same state', async () => {
    const [Lazy, loaded] = lazy();

    class Nav extends Model {
      page = 'a';
    }

    function Shell(props: { children?: Component.Node }) {
      return <main data-page={Nav.get().page}>{props.children}</main>;
    }

    function A() {
      return Nav.get().page == 'a' ? <p>A</p> : null;
    }

    function B() {
      return Nav.get().page == 'b' ? <><h2>B</h2><Lazy /></> : null;
    }

    class App extends Component {
      nav = new Nav();
      fallback = <i>loading</i>;

      render() {
        return <Shell><A /><B /></Shell>;
      }
    }

    const [app, root] = mount(App);

    pending(() => (app.nav.page = 'b'));
    await until(() => expect(Lazy).toHaveBeenCalled());
    await Promise.resolve();
    expect(root.textContent).toBe('A');

    loaded.resolve(() => <b>lazy</b>);
    await until(() => expect(root.textContent).toBe('Blazy'));
  });

  it('will not mount staged content dropped before it is inserted', async () => {
    const gate = mockPromise<void>();
    const mounted = vi.fn();
    const ref = vi.fn();

    class Nav extends Model {
      page = 'a';
    }

    class Child extends Component {
      protected new() {
        this.get(mounted);
      }

      render() {
        return <i ref={ref} />;
      }
    }

    const Wait = vi.fn((): Component.Node => {
      throw gate;
    });

    function Swap() {
      const { page } = Nav.get();
      return page == 'b' ? <><Child /><Wait /></> : null;
    }

    class App extends Component {
      nav = new Nav();
      shown = true;

      render() {
        return this.shown ? <Swap /> : null;
      }
    }

    const [app] = mount(App, {}, attached());

    pending(() => (app.nav.page = 'b'));
    await until(() => expect(Wait).toHaveBeenCalled());

    app.shown = false;
    await flushMicrotasks();
    gate.resolve();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(mounted).not.toHaveBeenCalled();
    expect(ref).not.toHaveBeenCalledWith(expect.anything());
  });

  describe('superseded and abandoned transitions', () => {
    class Nav extends Model {
      page = 'a';
      show = true;
    }

    function setup() {
      const gate = mockPromise<void>();

      function Title() {
        return <h1>{Nav.get().page}</h1>;
      }

      const Page = vi.fn((): Component.Node => {
        const { page } = Nav.get();
        if (page == 'b') throw gate;
        return <p>{page}</p>;
      });

      function Body() {
        return Nav.get().show ? <Page /> : null;
      }

      class App extends Component {
        nav = new Nav();
        fallback = <i>loading</i>;

        render() {
          return <><Title /><Body /></>;
        }
      }

      const [app, root] = mount(App);
      const go = (page: string) => track(pending(() => (app.nav.page = page)));
      const held = () => until(() => expect(Page.mock.results.at(-1)?.type).toBe('throw'));
      return { root, go, held, nav: app.nav };
    }

    it('will render a newer transition without waiting on a held one', async () => {
      const { root, go, held } = setup();

      go('b');
      await held();
      expect(root.textContent).toBe('aa');

      const settled = go('c');
      await until(() => {
        expect(root.textContent).toBe('cc');
        expect(settled()).toBe(true);
      });
    });

    it('will settle a transition back to the current page', async () => {
      const { root, go, held } = setup();

      go('b');
      await held();

      const settled = go('a');
      await until(() => {
        expect(root.textContent).toBe('aa');
        expect(settled()).toBe(true);
      });
    });

    it('will release a held batch when the scope holding it unmounts', async () => {
      const { root, go, held, nav } = setup();

      const settled = go('b');
      await held();
      expect(root.textContent).toBe('aa');

      nav.show = false;
      await until(() => {
        expect(root.textContent).toBe('b');
        expect(settled()).toBe(true);
      });
    });

    it('will take a later transition after the holding scope unmounts', async () => {
      const { root, go, held, nav } = setup();

      go('b');
      await held();
      nav.show = false;
      await until(() => expect(root.textContent).toBe('b'));

      const settled = go('c');
      await until(() => {
        expect(root.textContent).toBe('c');
        expect(settled()).toBe(true);
      });
    });
  });

  it('will hold a descendant while its parent suspends in a transition', async () => {
    const gate = mockPromise<void>();
    let open = false;
    gate.then(() => (open = true));

    class Nav extends Model {
      page = 'a';
    }

    function Child() {
      return <p>{Nav.get().page}</p>;
    }

    const Guard = vi.fn((): Component.Node => {
      if (Nav.get().page == 'b' && !open) throw gate;
      return <Child />;
    });

    class App extends Component {
      nav = new Nav();
      fallback = <i>loading</i>;

      render() {
        return <Guard />;
      }
    }

    const [app, root] = mount(App);

    pending(() => (app.nav.page = 'b'));
    await until(() => expect(Guard.mock.results.at(-1)?.type).toBe('throw'));
    expect(root.textContent).toBe('a');

    gate.resolve();
    await until(() => expect(root.textContent).toBe('b'));
  });

  describe('a failed render', () => {
    class Nav extends Model {
      page = 'a';
      other = 0;
    }

    it('will not render a descendant of a parent whose suspense rejects in a transition', async () => {
      const gate = mockPromise<void>();
      const failure = new Error('refused');
      const caught = vi.fn();
      const Secret = vi.fn(() => <p>secret</p>);
      let refused = false;
      gate.catch(() => (refused = true));

      function Child() {
        return Nav.get().page == 'b' ? <Secret /> : null;
      }

      function Guard(): Component.Node {
        if (Nav.get().page == 'b') throw refused ? failure : gate;
        return <Child />;
      }

      class App extends Component {
        nav = new Nav();

        catch(error: Error) {
          caught(error);
          this.fallback = <i>refused</i>;
          return new Promise<void>(() => {});
        }

        render() {
          return <Guard />;
        }
      }

      const [app, root] = mount(App);

      pending(() => (app.nav.page = 'b'));
      await flushMicrotasks();
      gate.reject(failure);

      await until(() => expect(root.textContent).toBe('refused'));
      expect(caught).toHaveBeenCalledWith(failure);
      expect(Secret).not.toHaveBeenCalled();
    });

    it('will not render a descendant updated while its parent recovers', async () => {
      const Secret = vi.fn((_: { other: number }) => <p>secret</p>);

      function Child() {
        const { page, other } = Nav.get();
        return page == 'b' ? <Secret other={other} /> : null;
      }

      function Guard(): Component.Node {
        if (Nav.get().page == 'b') throw new Error('refused');
        return <Child />;
      }

      class App extends Component {
        nav = new Nav();

        catch() {
          this.fallback = <i>refused</i>;
          return new Promise<void>(() => {});
        }

        render() {
          return <Guard />;
        }
      }

      const [app, root] = mount(App);

      pending(() => (app.nav.page = 'b'));
      await until(() => expect(root.textContent).toBe('refused'));

      app.nav.other = 1;
      await flushMicrotasks();
      await new Promise((resolve) => setTimeout(resolve));

      expect(Secret).not.toHaveBeenCalled();
    });

    it('will settle a transition over a descendant held while its parent recovers', async () => {
      function Child() {
        return <b>{Nav.get().other}</b>;
      }

      function Guard(): Component.Node {
        if (Nav.get().page == 'b') throw new Error('refused');
        return <Child />;
      }

      class App extends Component {
        nav = new Nav();

        catch() {
          this.fallback = <i>refused</i>;
          return new Promise<void>(() => {});
        }

        render() {
          return <Guard />;
        }
      }

      const [app, root] = mount(App);
      let settled = false;

      app.nav.page = 'b';
      await until(() => expect(root.textContent).toBe('refused'));

      app.nav.other = 1;
      await flushMicrotasks();

      pending(() => (app.nav.other = 2)).then(() => (settled = true));
      await until(() => expect(settled).toBe(true));
    });

    it('will update the fallback a catch draws after its own render fails again', async () => {
      let detail!: Detail;
      const caught = vi.fn();

      class Detail extends Component {
        n = 0;

        render() {
          return <b>{this.n}</b>;
        }
      }

      class App extends Component {
        catch() {
          caught();
          this.fallback = <i>err<Detail is={(instance: Detail) => void (detail = instance)} /></i>;
        }

        render(): Component.Node {
          throw new Error('broken');
        }
      }

      const [, root] = mount(App);

      await until(() => expect(caught).toHaveBeenCalledTimes(2));
      await flushMicrotasks();
      expect(root.textContent).toBe('err0');

      detail.n = 1;
      await until(() => expect(root.textContent).toBe('err1'));
    });

    it('will hold a descendant of a failed render after a failed render around it recovers', async () => {
      const Leaf = vi.fn(() => <b>{Nav.get().other}</b>);
      const retries: (() => void)[] = [];

      class Flags extends Model {
        outer = false;
        inner = false;
      }

      function Inner(): Component.Node {
        if (Flags.get().inner) throw new Error('inner');
        return <Leaf />;
      }

      const inner = <Inner />;

      function Outer(): Component.Node {
        if (Flags.get().outer) throw new Error('outer');
        return inner;
      }

      class App extends Component {
        nav = new Nav();
        flags = new Flags();

        catch() {
          this.fallback = <i>refused</i>;
          return new Promise<void>((resolve) => retries.push(resolve));
        }

        render() {
          return <Outer />;
        }
      }

      const [app, root] = mount(App);

      app.flags.inner = true;
      await until(() => expect(retries).toHaveLength(1));

      app.flags.outer = true;
      await until(() => expect(retries).toHaveLength(2));

      app.flags.outer = false;
      retries[1]();
      await flushMicrotasks();
      await new Promise((resolve) => setTimeout(resolve));

      Leaf.mockClear();
      app.nav.other = 1;
      await flushMicrotasks();
      await new Promise((resolve) => setTimeout(resolve));

      expect(Leaf).not.toHaveBeenCalled();
      expect(root.textContent).toBe('refused');
    });

    it('will render a parent before a child whose probe fails', async () => {
      const caught = vi.fn();

      class Store extends Model {
        item: { name: string } | undefined = { name: 'a' };
      }

      function Child() {
        return <b>{Store.get().item!.name}</b>;
      }

      function Parent() {
        return Store.get().item ? <Child /> : <i>none</i>;
      }

      class App extends Component {
        store = new Store();

        catch(error: Error) {
          caught(error);
        }

        render() {
          return <Parent />;
        }
      }

      const [app, root] = mount(App);

      pending(() => (app.store.item = undefined));

      await until(() => expect(root.textContent).toBe('none'));
      expect(caught).not.toHaveBeenCalled();
    });

    it.each([
      ['urgent', (work: () => void) => work()],
      ['in a transition', pending]
    ])('will show an update held while it failed once it renders again (%s)', async (_, run) => {
      const list = new has.List(['one']);
      let retry!: () => void;

      class Kid extends Component {
        n = 0;

        render() {
          return <b>{this.n}</b>;
        }
      }

      let kid!: Kid;

      function Guard(): Component.Node {
        if (Nav.get().page == 'b') throw new Error('refused');
        return <p>{list}<Kid is={(instance: Kid) => void (kid = instance)} /></p>;
      }

      class App extends Component {
        nav = new Nav();

        catch() {
          this.fallback = <i>refused</i>;
          return new Promise<void>((resolve) => (retry = resolve));
        }

        render() {
          return <Guard />;
        }
      }

      const [app, root] = mount(App);

      expect(root.textContent).toBe('one0');

      run(() => {
        app.nav.page = 'b';
        list.push('two');
        kid.n = 5;
      });

      await until(() => expect(root.textContent).toBe('refused'));

      app.nav.page = 'a';
      retry();

      await until(() => expect(root.textContent).toBe('onetwo5'));
    });

    it('will render a child update when its parent throws without a catch', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});

      class Store extends Model {
        n = 0;
        broken = false;
      }

      function Child() {
        return <b>{Store.get().n}</b>;
      }

      const child = <Child />;

      function Parent(): Component.Node {
        if (Store.get().broken) throw new Error('broken');
        return child;
      }

      class App extends Component {
        store = new Store();

        render() {
          return <Parent />;
        }
      }

      const [app, root] = mount(App);

      app.store.broken = true;
      app.store.n = 1;

      await until(() => expect(root.textContent).toBe('1'));
      expect(error).toHaveBeenCalledWith(new Error('broken'));
      error.mockRestore();
    });
  });

  it('will recover an error thrown while probing a transition', async () => {
    const caught = vi.fn();

    class Flag extends Model {
      on = false;
    }

    function Broken() {
      if (Flag.get().on) throw new Error('broken');
      return <p>fine</p>;
    }

    class App extends Component {
      flag = new Flag();
      fallback = <i>failed</i>;

      catch(error: Error) {
        caught(error.message);
      }

      render() {
        return <Broken />;
      }
    }

    const [app] = mount(App);

    pending(() => (app.flag.on = true));
    await until(() => expect(caught).toHaveBeenCalledWith('broken'));
  });

  describe('a held redirect', () => {
    const REDIRECT = Symbol.for('@expressive/router#redirect');
    const HOLD = Symbol.for('@expressive/router#hold-redirect');

    function redirect() {
      return Object.defineProperty(new Error('redirecting'), REDIRECT, { value: true });
    }

    function held(view: 'screen' | 'fresh' | 'prop' = 'screen') {
      const thrown = redirect();
      const caught = vi.fn<() => Promise<void>>();
      const parent = vi.fn(() => new Promise<void>(() => {}));
      let fixed = false;

      class Flag extends Model {
        next = false;
        count = 0;
      }

      function Screen(props: { next?: boolean }) {
        const flag = Flag.get();
        const next = view == 'prop' ? props.next : flag.next;

        void flag.count;
        if (next && !fixed) throw thrown;
        return <p>{next ? 'next' : 'current'}</p>;
      }

      class App extends Component {
        flag = new Flag();
        fallback = <i>recovering</i>;

        catch() {
          return caught().then(() => void (fixed = true));
        }

        render() {
          if (view == 'prop') return <Screen next={this.flag.next} />;
          if (view == 'fresh' && this.flag.next) return <b><Screen /></b>;
          return <Screen />;
        }
      }

      class Root extends Component {
        app!: App;

        render() {
          return <Component catch={parent}>
            <App is={(app) => {
              this.app = app;
              Object.defineProperty(app, HOLD, { value: true });
            }} />
          </Component>;
        }
      }

      const [{ app }, root, release] = mount(Root);

      return { app, root, release, caught, parent, thrown };
    }

    it('will hold current content through a pending catch', async () => {
      const gate = mockPromise<void>();
      const { app, root, caught } = held();

      caught.mockReturnValue(gate);

      const settled = track(pending(() => (app.flag.next = true)));
      await until(() => expect(caught).toHaveBeenCalled());
      expect(root.textContent).toBe('current');
      expect(settled()).toBe(false);

      gate.resolve();
      await until(() => expect(root.textContent).toBe('next'));
      expect(settled()).toBe(true);
    });

    it('will hold through a redirect from a view mounted in the update', async () => {
      const gate = mockPromise<void>();
      const { app, root, caught } = held('fresh');

      caught.mockReturnValue(gate);

      pending(() => (app.flag.next = true));
      await until(() => expect(caught).toHaveBeenCalledTimes(1));
      expect(root.textContent).toBe('current');

      gate.resolve();
      await until(() => expect(root.textContent).toBe('next'));
    });

    it('will hold through a redirect after suspending under a provider', async () => {
      const page = mockPromise<void>();
      const gate = mockPromise<void>();
      let paged = false;
      let fixed = false;

      function Page() {
        if (!paged) throw page.then(() => void (paged = true));
        if (!fixed) throw redirect();
        return <p>next</p>;
      }

      class Box extends Model {}

      class Slot extends Component {
        box = new Box();
        next = false;
        fallback = <i>recovering</i>;

        catch() {
          return gate.then(() => void (fixed = true));
        }

        render() {
          return this.next ? <Component for={this.box}><Page /></Component> : null;
        }
      }

      let slot!: Slot;
      const root = place(
        <Component catch={() => new Promise<void>(() => {})}>
          <b>current</b>
          <Slot is={(self) => void Object.defineProperty(slot = self, HOLD, { value: true })} />
        </Component>
      );

      pending(() => (slot.next = true));
      await flushMicrotasks();
      page.resolve();
      await until(() => expect(paged).toBe(true));
      await flushMicrotasks();
      expect(root.textContent).toBe('current');

      gate.resolve();
      await until(() => expect(root.textContent).toBe('currentnext'));
    });

    it('will show the fallback for a redirect from a provider committed since it suspended', async () => {
      const page = mockPromise<void>();
      let paged = false;

      function Page(props: { n?: number }) {
        if (!paged) throw page.then(() => void (paged = true));
        if (props.n) throw redirect();
        return <p>next</p>;
      }

      class Box extends Model {}

      class Slot extends Component {
        box = new Box();
        next = false;
        n = 0;
        fallback = <i>recovering</i>;

        catch() {
          return new Promise<void>(() => {});
        }

        render() {
          return this.next ? <Component for={this.box}><Page n={this.n} /></Component> : null;
        }
      }

      let slot!: Slot;
      const root = place(
        <Component catch={() => new Promise<void>(() => {})}>
          <b>current</b>
          <Slot is={(self) => void Object.defineProperty(slot = self, HOLD, { value: true })} />
        </Component>
      );

      pending(() => (slot.next = true));
      await flushMicrotasks();
      page.resolve();
      await until(() => expect(root.textContent).toBe('currentnext'));

      pending(() => (slot.n = 1));
      await until(() => expect(root.textContent).toBe('currentrecovering'));
    });

    it('will show the fallback for a redirect from a view patched in the update', async () => {
      const gate = mockPromise<void>();
      const { app, root, caught } = held('prop');

      caught.mockReturnValue(gate);

      pending(() => (app.flag.next = true));
      await until(() => expect(caught).toHaveBeenCalled());
      expect(root.textContent).toBe('recovering');

      gate.resolve();
      await until(() => expect(root.textContent).toBe('next'));
    });

    it('will settle the transition when unmounted mid-hold', async () => {
      const { app, root, caught, release } = held();

      caught.mockReturnValue(new Promise(() => {}));

      const settled = track(pending(() => (app.flag.next = true)));
      await until(() => expect(caught).toHaveBeenCalled());
      expect(settled()).toBe(false);

      release();
      await flushMicrotasks();
      expect(settled()).toBe(true);
      expect(root.textContent).toBe('');
    });

    it('will settle a transition whose catch was superseded', async () => {
      const first = mockPromise<void>();
      const { app, root, caught } = held();

      caught.mockReturnValueOnce(first).mockReturnValue(new Promise(() => {}));

      const settled = track(pending(() => (app.flag.next = true)));
      await until(() => expect(caught).toHaveBeenCalledTimes(1));

      pending(() => app.flag.count++);
      await until(() => expect(caught).toHaveBeenCalledTimes(2));

      first.resolve();
      await flushMicrotasks();
      expect(settled()).toBe(true);
      expect(root.textContent).toBe('current');
    });

    it('will pass a rejected catch to the next boundary', async () => {
      const { app, root, caught, parent, thrown } = held();

      caught.mockImplementation(() => Promise.reject(thrown));

      const settled = track(pending(() => (app.flag.next = true)));
      await until(() => expect(parent).toHaveBeenCalledWith(thrown, expect.anything()));
      expect(settled()).toBe(true);
      expect(root.textContent).toBe('');
    });
  });

  it('will retry a caught error once, then wait for an update', async () => {
    const caught = vi.fn();

    class Flag extends Model {
      broken = true;
    }

    function Leaf() {
      if (Flag.get().broken) throw new Error('broken');
      return <b>fixed</b>;
    }

    class App extends Component {
      flag = new Flag();
      fallback = <i>recovering</i>;

      catch(error: Error) {
        caught(error.message);
      }

      render() {
        return <Leaf />;
      }
    }

    const [app, root] = mount(App);

    await flushMicrotasks();
    await flushMicrotasks();
    expect(caught).toHaveBeenCalledTimes(2);
    expect(root.textContent).toBe('recovering');

    app.flag.broken = false;
    await flushMicrotasks();
    expect(root.textContent).toBe('fixed');
  });

  it('will return to the nearest boundary after a caught error', async () => {
    const loaded = mockPromise<void>();

    class Mode extends Model {
      stage = 0;
    }

    function Leaf() {
      const { stage } = Mode.get();
      if (stage == 0) throw new Error('once');
      if (stage == 2) throw loaded;
      return <b>leaf</b>;
    }

    class Outer extends Component {
      mode = new Mode();
      fallback = <i>outer</i>;

      catch() {
        this.mode.stage = 1;
      }

      render() {
        return <Component for={this.mode} fallback={<i>inner</i>}><Leaf /></Component>;
      }
    }

    const [outer, root] = mount(Outer);

    await flushMicrotasks();
    await flushMicrotasks();
    expect(root.textContent).toBe('leaf');

    outer.mode.stage = 2;
    await flushMicrotasks();
    expect(root.textContent).toBe('inner');
  });

  it('will hide portal content while its boundary shows a fallback', async () => {
    const [Lazy, loaded] = lazy();
    const target = document.createElement('aside');

    class App extends Component {
      fallback = <i>loading</i>;
      extra = true;

      render() {
        return <><Portal into={target}><b>modal</b></Portal>{this.extra && <Portal into={target}><u>extra</u></Portal>}<Lazy /></>;
      }
    }

    const [app, root] = mount(App);
    expect(root.textContent).toBe('loading');
    expect(target.textContent).toBe('');

    app.extra = false;
    await flushMicrotasks();
    loaded.resolve(() => <span>ready</span>);
    await flushMicrotasks();
    expect(root.textContent).toBe('ready');
    expect(target.textContent).toBe('modal');
  });

  it('will suspend on a non-native thenable', async () => {
    let resolve!: () => void;
    let ready = false;
    const thenable = {
      then(done: () => void) {
        resolve = () => {
          ready = true;
          done();
        };
      }
    };

    function Leaf() {
      if (!ready) throw thenable;
      return <b>ready</b>;
    }

    class App extends Component {
      fallback = <i>loading</i>;

      render() {
        return <Leaf />;
      }
    }

    const root = place(<App />);
    expect(root.textContent).toBe('loading');

    resolve();
    await flushMicrotasks();
    expect(root.textContent).toBe('ready');
  });

  it('will re-render a prop-driven child at the priority of a deferred patch', async () => {
    class Child extends Component {
      label = '';

      render() {
        return <span>{this.label}</span>;
      }
    }

    class Parent extends Component {
      label = 'a';

      render() {
        return <Child label={this.label} />;
      }
    }

    const [parent, root] = mount(Parent);

    const settled = pending(() => (parent.label = 'b'));
    expect(root.textContent).toBe('a');

    await settled;
    expect(root.textContent).toBe('b');
  });

  it('will retain committed content until repeated suspension settles', async () => {
    const first = mockPromise<void>();
    const second = mockPromise<void>();
    let stage = 0;

    function Next() {
      if (stage == 0) throw first;
      if (stage == 1) throw second;
      return <p>next</p>;
    }

    class App extends Component {
      next = false;
      fallback = <i>loading</i>;

      render() {
        return this.next ? <Next /> : <p>current</p>;
      }
    }

    const [app, root] = mount(App);

    const settled = track(pending(() => (app.next = true)));
    await flushMicrotasks();
    expect(root.textContent).toBe('current');
    expect(settled()).toBe(false);

    stage = 1;
    first.resolve();
    await flushMicrotasks();
    await flushMicrotasks();
    expect(root.textContent).toBe('current');
    expect(settled()).toBe(false);

    stage = 2;
    second.resolve();
    await flushMicrotasks();
    await flushMicrotasks();
    expect(root.textContent).toBe('next');
    expect(settled()).toBe(true);
  });

  it('will invoke Component.catch and retry rendering', async () => {
    const caught = vi.fn();

    class App extends Component {
      failed = true;
      fallback = <i>recovering</i>;

      catch(error: Error) {
        caught(error.message);
        this.failed = false;
      }

      render() {
        if (this.failed) throw new Error('broken');
        return <p>recovered</p>;
      }
    }

    const root = place(<App />);
    expect(root.textContent).toBe('recovering');

    await flushMicrotasks();
    expect(caught).toHaveBeenCalledWith('broken');
    expect(root.textContent).toBe('recovered');
  });

  it.each([
    ['a load resolving', false, true],
    ['a suspension rejecting', false, false],
    ['a recovery resolving', true, true],
    ['a recovery rejecting', true, false]
  ])('will ignore %s after unmount', async (_, recover, resolve) => {
    const [Lazy, gate] = lazy();

    class App extends Component {
      fallback = <i>loading</i>;

      catch() {
        if (recover) return gate as Promise<any>;
        throw new Error('should not recover');
      }

      render() {
        if (recover) throw new Error('broken');
        if (resolve) return <Lazy />;
        throw gate;
      }
    }

    const [, root, release] = mount(App);
    release();

    if (resolve) gate.resolve(() => <p>late</p>);
    else gate.reject(new Error('late'));
    await flushMicrotasks();

    expect(root.textContent).toBe('');
  });

  it('will settle pending work when a suspended scope unmounts', async () => {
    const [Lazy, loaded] = lazy();

    class App extends Component {
      next = false;
      fallback = <i>loading</i>;

      render() {
        return this.next ? <Lazy /> : <p>current</p>;
      }
    }

    const [app, root, release] = mount(App);

    const settled = track(pending(() => (app.next = true)));
    await until(() => expect(Lazy).toHaveBeenCalled());
    expect(settled()).toBe(false);

    release();
    await flushMicrotasks();

    expect(settled()).toBe(true);
    expect(root.textContent).toBe('');

    loaded.resolve(() => <p>late</p>);
    await flushMicrotasks();

    expect(settled()).toBe(true);
    expect(root.textContent).toBe('');
  });

  it('will reject a promise without a boundary', () => {
    const pending = mockPromise<void>();

    function Wait(): Component.Node {
      throw pending;
    }

    const root = document.createElement('main');
    expect(() => render(<Wait />, root)).toThrow(pending);
    expect(root.textContent).toBe('');
  });

  it('will recover a rejected suspension through Component.catch', async () => {
    const pending = mockPromise<void>();
    const caught = vi.fn();

    function Wait(): Component.Node {
      throw pending;
    }

    class App extends Component {
      ready = false;
      fallback = <i>loading</i>;

      catch(error: Error) {
        caught(error.message);
        this.ready = true;
      }

      render() {
        return this.ready ? <p>ready</p> : <Wait />;
      }
    }

    const root = place(<App />);
    pending.reject(new Error('offline'));
    await flushMicrotasks();

    expect(caught).toHaveBeenCalledWith('offline');
    expect(root.textContent).toBe('ready');
  });

  it('will hand catch a failed load read through a getter', async () => {
    const load = mockPromise<string>();

    class App extends Component {
      data = set(() => load);
      fallback: Component.Node = <i>loading</i>;

      get text() {
        return this.data;
      }

      catch(error: Error) {
        this.fallback = <b>{error.message}</b>;
        return new Promise<void>(() => {});
      }

      render() {
        return <p>{this.text}</p>;
      }
    }

    const root = place(<App />);
    expect(root.textContent).toBe('loading');

    load.reject(new Error('offline'));
    await flushMicrotasks();

    expect(root.textContent).toBe('offline');
  });

  it('will show a fallback catch sets while its boundary is hidden', async () => {
    const pending = mockPromise<void>();

    function Wait(): Component.Node {
      throw pending;
    }

    class App extends Component {
      fallback: Component.Node = <i>loading</i>;

      catch(error: Error) {
        this.fallback = <b>{error.message}</b>;
      }

      render() {
        return <Wait />;
      }
    }

    const root = place(<App />);
    expect(root.textContent).toBe('loading');

    pending.reject(new Error('refused'));
    await flushMicrotasks();

    expect(root.textContent).toBe('refused');
  });

  it('will not draw a fallback for a boundary catch unmounts', async () => {
    const pending = mockPromise<void>();
    const rejected = vi.fn();

    function Wait(): Component.Node {
      throw pending;
    }

    class App extends Component {
      fallback: Component.Node = <i>loading</i>;

      catch() {
        release();
      }

      render() {
        return <Wait />;
      }
    }

    const [, root, release] = mount(App);
    expect(root.textContent).toBe('loading');

    process.on('unhandledRejection', rejected);
    pending.reject(new Error('refused'));
    await flushMicrotasks();
    await new Promise((resolve) => setTimeout(resolve));
    process.off('unhandledRejection', rejected);

    expect(rejected).not.toHaveBeenCalled();
    expect(root.textContent).toBe('');
  });

  it('will bubble an unhandled child error to its parent boundary', async () => {
    let failed = true;
    const caught = vi.fn((_message: string) => {
      failed = false;
    });

    class Child extends Component {
      render() {
        if (failed) throw new Error('child');
        return <p>restored</p>;
      }
    }

    class Parent extends Component {
      catch(error: Error) {
        caught(error.message);
      }

      render() {
        return <Child />;
      }
    }

    const root = place(<Parent />);
    await flushMicrotasks();

    expect(caught).toHaveBeenCalledWith('child');
    expect(root.textContent).toBe('restored');
  });

  it('will hold an escalated boundary until its catch completes', async () => {
    const handled = mockPromise<void>();

    class Inner extends Component {
      broken = true;

      async catch(error: Error) {
        this.broken = false;
        throw error;
      }

      render() {
        if (this.broken) throw new Error('broken');
        return <p>content</p>;
      }
    }

    class Outer extends Component {
      fallback = <i>outer</i>;

      catch() {
        return handled;
      }

      render() {
        return <Inner />;
      }
    }

    const root = place(<Outer />);
    await until(() => expect(root.textContent).toBe('outer'));

    handled.resolve();
    await until(() => expect(root.textContent).toBe('content'));
  });

  it('will stop at the last boundary when a catch rethrows', async () => {
    const caught = vi.fn();
    const rejected = vi.fn();
    const handler = (event: PromiseRejectionEvent | Event) => {
      rejected();
      event.preventDefault();
    };

    class Inner extends Component {
      fallback = <i>inner</i>;

      async catch(error: Error) {
        caught(error.message);
        throw error;
      }

      render(): Component.Node {
        throw new Error('broken');
      }
    }

    window.addEventListener('unhandledrejection', handler);
    process.on('unhandledRejection', rejected);

    try {
      const root = place(<Inner />);
      await until(() => expect(rejected).toHaveBeenCalled());

      expect(caught).toHaveBeenCalledOnce();
      expect(root.textContent).toBe('inner');
    } finally {
      window.removeEventListener('unhandledrejection', handler);
      process.off('unhandledRejection', rejected);
    }
  });

  it('will hold until the latest catch for a scope completes', async () => {
    const calls = [mockPromise<void>(), mockPromise<void>()];
    let count = 0;
    let inner!: Inner;

    class Inner extends Component {
      step = 0;

      render() {
        const { step } = this;
        if (step < 2) throw new Error(`broken ${step}`);
        return <p>content</p>;
      }
    }

    class Outer extends Component {
      fallback = <i>outer</i>;

      catch() {
        return calls[count++];
      }

      render() {
        return <Inner is={(value) => void (inner = value)} />;
      }
    }

    const root = place(<Outer />);
    await flushMicrotasks();

    inner.step = 1;
    await flushMicrotasks();
    inner.step = 2;
    await flushMicrotasks();

    calls[0].resolve();
    await until(() => {
      expect(count).toBe(2);
      expect(root.textContent).toBe('outer');
    });

    calls[1].resolve();
    await until(() => expect(root.textContent).toBe('content'));
  });

  it('will pass a rejected recovery to the next boundary', async () => {
    let restored = false;
    const outer = vi.fn((_message: string) => {
      restored = true;
    });

    class Inner extends Component {
      catch() {
        return Promise.reject('escalated');
      }

      render() {
        if (!restored) throw 'initial';
        return <p>restored</p>;
      }
    }

    class Outer extends Component {
      catch(error: Error) {
        outer(error.message);
      }

      render() {
        return <Inner />;
      }
    }

    const root = place(<Outer />);
    await flushMicrotasks();

    expect(outer).toHaveBeenCalledWith('escalated');
    expect(root.textContent).toBe('restored');
  });

  it.fails('will not render a child its parent removes in the same transition', async () => {
    const seen: unknown[] = [];

    class Parent extends Component {
      value?: { id: number } = { id: 1 };

      render() {
        return this.value ? <Child /> : <p>none</p>;
      }
    }

    const Child = () => {
      const { value } = Parent.get();
      seen.push(value);
      return <b>{value!.id}</b>;
    };

    let parent!: Parent;
    const root = place(<Parent is={(p) => void (parent = p)} fallback={null} />);
    pending(() => (parent.value = undefined));
    await flushMicrotasks();
    await flushMicrotasks();

    expect(root.textContent).toBe('none');
    expect(seen).toEqual([{ id: 1 }]);
  });

  describe('loader components', () => {
    it('will render the component a loader resolves with its props', async () => {
      const loaded = mockPromise<{ default: (props: { name: string }) => Component.Node }>();
      const load = vi.fn(() => loaded);
      const Greeting = (_props: { name: string }) => load();
      const root = place(<Component fallback={<i>loading</i>}><Greeting name="Ada" /><Greeting name="Bob" /></Component>);
      expect(root.textContent).toBe('loading');

      loaded.resolve({ default: ({ name }) => <b>{name}</b> });
      await flushMicrotasks();

      expect(root.textContent).toBe('AdaBob');
      expect(load).toBeCalledTimes(1);

      render(<Greeting name="Cy" />, document.createElement('main'));
      expect(load).toBeCalledTimes(1);
    });

    it('will render a resolved Component class', async () => {
      class Counter extends Component {
        count = 0;

        render() {
          return <b>{this.count}</b>;
        }
      }

      const Lazy = (_props: { count: number }) => Promise.resolve(Counter);
      const root = place(<Component fallback={<i>loading</i>}><Lazy count={3} /></Component>);

      await flushMicrotasks();
      await flushMicrotasks();
      expect(root.textContent).toBe('3');
    });

    it('will catch a loader resolving no component', async () => {
      const caught: string[] = [];
      const Page = () => Promise.resolve({} as { default: () => null });

      class App extends Component {
        fallback = <i>wait</i>;

        catch(error: Error) {
          caught.push(error.message);
          return new Promise<void>(() => {});
        }

        render() {
          return <Page />;
        }
      }

      render(<App />, document.createElement('main'));
      await flushMicrotasks();
      await flushMicrotasks();

      expect(caught).toEqual([expect.stringContaining('Page() resolved no component.')]);
    });
  });
});
