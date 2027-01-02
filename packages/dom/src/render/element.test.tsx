import { afterEach, describe, expect, it, vi } from 'vitest';

import { Component, Model, pending, set } from '@expressive/mvc';

import { Portal, render, style } from '../index';
import { attached, flushMicrotasks, lazy, mockPromise, mockWarn, mount, place, until } from '../../test.setup';

if (false) {
  // @ts-expect-error @expressive/dom uses className, not the class attribute name.
  <div class="legacy" />;
}

describe('element', () => {
  it('will patch native properties, events, styles, refs and raw HTML', async () => {
    const first = vi.fn();
    const second = vi.fn();
    const capture = vi.fn();
    const refs: Array<Element | null> = [];
    const objectRef: { current: HTMLDivElement | null } = { current: null };

    class Native extends Component {
      mode = 0;

      render() {
        if (this.mode == 0)
          return (
            <div
              aria-label="greeting"
              className="ready"
              data-state="open"
              hidden
              onClick={first}
              onClickCapture={capture}
              ref={(node) => refs.push(node)}
              style={{
                flexGrow: 1,
                lineHeight: 1.2,
                opacity: 0.5,
                width: 10,
                zIndex: 2
              }}
              tabIndex={2}
              title="before"
            >
              <span>safe</span>
            </div>
          );

        if (this.mode == 1)
          return (
            <div
              className="next"
              data-state={false}
              hidden={false}
              onClick={second}
              ref={(node) => refs.push(node)}
              style={['next-style', { height: 12 }]}
              tabIndex={undefined}
            >
              after
            </div>
          );

        if (this.mode == 2)
          return <div dangerouslySetInnerHTML={{ __html: '<b>trusted</b>' }} />;

        if (this.mode == 3)
          return <div ref={objectRef} style={{ color: 'red', flexGrow: 0, height: null, width: 0 }}>children</div>;

        return <div style={null}>unstyled</div>;
      }
    }

    const [view, root, release] = mount(Native);
    const node = root.querySelector('div')!;

    expect(node.className).toBe('ready');
    expect(node.getAttribute('aria-label')).toBe('greeting');
    expect(node.getAttribute('data-state')).toBe('open');
    expect(node.hidden).toBe(true);
    expect(node.style.flexGrow).toBe('1');
    expect(node.style.lineHeight).toBe('1.2');
    expect(node.style.opacity).toBe('0.5');
    expect(node.style.width).toBe('10px');
    expect(node.style.zIndex).toBe('2');
    node.click();
    expect(first).toHaveBeenCalledOnce();
    expect(capture).toHaveBeenCalledOnce();

    view.mode = 1;
    await flushMicrotasks();
    expect(root.querySelector('div')).toBe(node);
    expect(node.className).toBe('next next-style');
    expect(node.getAttribute('data-state')).toBe('false');
    expect(node.hidden).toBe(false);
    expect(node.title).toBe('');
    expect(node.style.height).toBe('12px');
    node.click();
    expect(first).toHaveBeenCalledOnce();
    expect(capture).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();

    view.mode = 2;
    await flushMicrotasks();
    expect(node.innerHTML).toBe('<b>trusted</b>');

    view.mode = 3;
    await flushMicrotasks();
    expect(node.textContent).toBe('children');
    expect(node.style.color).toBe('red');
    expect(node.style.height).toBe('');
    expect(node.style.flexGrow).toBe('0');
    expect(node.style.width).toBe('0px');
    expect(node.tabIndex).toBe(-1);
    expect(node.hasAttribute('tabindex')).toBe(false);
    expect(objectRef.current).toBe(node);

    view.mode = 4;
    await flushMicrotasks();
    expect(node.textContent).toBe('unstyled');
    expect(node.style.color).toBe('');

    release();
    expect(refs[0]).toBe(node);
    expect(refs.at(-1)).toBe(null);
    expect(objectRef.current).toBeNull();
  });

  it('will set and remove inline custom properties', async () => {
    class View extends Component {
      gap: string | undefined = '4px';

      render() {
        return <div style={{ ['--gap' as 'color']: this.gap }} />;
      }
    }

    const [view, root] = mount(View);
    const node = root.querySelector('div')!;

    expect(node.style.getPropertyValue('--gap')).toBe('4px');

    view.gap = undefined;
    await flushMicrotasks();
    expect(node.style.getPropertyValue('--gap')).toBe('');
  });

  it('will bind camel-cased, multi-word and React-spelled events', () => {
    const keyDown = vi.fn();
    const pointerDown = vi.fn();
    const clicked = vi.fn();
    const values: string[] = [];
    const root = attached();

    render(
      <>
        <input
          autoFocus
          onKeyDown={(event) => keyDown(event.key)}
          onPointerDownCapture={pointerDown}
          onInput={(event) => values.push(event.currentTarget.value)}
        />
        <span onDoubleClick={clicked} />
      </>,
      root
    );
    const node = root.querySelector('input')!;

    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    node.dispatchEvent(new Event('pointerdown'));
    node.value = 'typed';
    node.dispatchEvent(new Event('input', { bubbles: true }));
    root.querySelector('span')!.dispatchEvent(new MouseEvent('dblclick'));

    expect(document.activeElement).toBe(node);
    expect(keyDown).toHaveBeenCalledWith('Enter');
    expect(pointerDown).toHaveBeenCalledTimes(1);
    expect(values).toEqual(['typed']);
    expect(clicked).toHaveBeenCalledOnce();
  });

  it('will remove attributes without leaving reflected values', async () => {
    class Link extends Component {
      on = true;

      render() {
        return <a href={this.on ? '/next' : undefined} id={this.on ? 'link' : undefined}>go</a>;
      }
    }

    const [view, root] = mount(Link);
    const node = root.querySelector('a')!;

    view.on = false;
    await flushMicrotasks();
    expect(node.hasAttribute('href')).toBe(false);
    expect(node.hasAttribute('id')).toBe(false);
  });

  it('will restore controlled values when an element re-renders', async () => {
    class Form extends Component {
      text = 'fixed';
      on = false;
      tick = 0;

      render() {
        return <>{this.tick}<input value={this.text} /><input type="checkbox" checked={this.on} /></>;
      }
    }

    const [view, root] = mount(Form);
    const [text, box] = root.querySelectorAll('input');

    text.value = 'typed';
    box.checked = true;
    view.tick++;
    await flushMicrotasks();

    expect(text.value).toBe('fixed');
    expect(box.checked).toBe(false);
  });

  it('will attach refs after children mount', () => {
    let count = -1;
    place(<ul ref={(node) => { if (node) count = node.children.length; }}><li /><li /></ul>);

    expect(count).toBe(2);
  });

  it('will switch from children to raw HTML', async () => {
    const Child = () => <b>child</b>;

    class View extends Component {
      raw = false;

      render() {
        return this.raw
          ? <div dangerouslySetInnerHTML={{ __html: '<i>raw</i>' }} />
          : <div><Child /></div>;
      }
    }

    const [view, root] = mount(View);

    view.raw = true;
    await flushMicrotasks();
    expect(root.querySelector('div')!.innerHTML).toBe('<i>raw</i>');
  });

  it('will type SVG attributes and custom properties', () => {
    const root = place(
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" style={{ '--tone': 'red' }}>
        <path d="M0 0L10 10" fill="none" stroke="red" transform="scale(1)" />
      </svg>
    );

    const path = root.querySelector('path')!;
    expect(path.getAttribute('d')).toBe('M0 0L10 10');
    expect(path.getAttribute('stroke')).toBe('red');
    expect(root.querySelector('svg')!.style.getPropertyValue('--tone')).toBe('red');
  });

  it('will assign and remove settable properties on SVG elements', async () => {
    class Dial extends Component {
      on = true;

      render() {
        return <svg tabIndex={this.on ? 0 : undefined} viewBox="0 0 10 10" />;
      }
    }

    const [dial, root] = mount(Dial);
    const svg = root.querySelector('svg')!;

    expect(svg.getAttribute('tabindex')).toBe('0');
    expect(svg.hasAttribute('tabIndex')).toBe(false);
    expect(svg.getAttribute('viewBox')).toBe('0 0 10 10');

    dial.on = false;
    await flushMicrotasks();
    expect(svg.hasAttribute('tabindex')).toBe(false);
  });

  it('will write contentEditable as an enumerated attribute', () => {
    const root = place(<><div contentEditable={false} /><div contentEditable={true} /></>);
    const [off, on] = root.querySelectorAll('div');

    expect(off.getAttribute('contenteditable')).toBe('false');
    expect(on.getAttribute('contenteditable')).toBe('true');
  });

  it('will stringify booleans on data and enumerated attributes', async () => {
    class Flags extends Component {
      on = true;

      render() {
        const { on } = this;
        return <a data-on={on} draggable={on} spellcheck={!on} aria-hidden={on} />;
      }
    }

    const [flags, root] = mount(Flags);
    const link = root.querySelector('a')!;

    expect(link.getAttribute('data-on')).toBe('true');
    expect(link.getAttribute('draggable')).toBe('true');
    expect(link.getAttribute('spellcheck')).toBe('false');
    expect(link.getAttribute('aria-hidden')).toBe('true');

    flags.on = false;
    await flushMicrotasks();
    expect(link.getAttribute('data-on')).toBe('false');
    expect(link.getAttribute('draggable')).toBe('false');
    expect(link.getAttribute('spellcheck')).toBe('true');
    expect(link.getAttribute('aria-hidden')).toBe('false');
  });

  it('will focus an autofocus element only once it is inserted', async () => {
    class Editor extends Component {
      editing = false;
      tick = 0;

      render() {
        const { editing, tick } = this;
        return editing ? <input autofocus data-tick={tick} /> : <button>edit</button>;
      }
    }

    const detached = place(<input autofocus />);
    const [editor, root] = mount(Editor, {}, attached());

    expect(document.activeElement).not.toBe(detached.querySelector('input'));

    editor.editing = true;
    await flushMicrotasks();
    const input = root.querySelector('input')!;
    expect(document.activeElement).toBe(input);

    input.blur();
    editor.tick++;
    await flushMicrotasks();
    expect(document.activeElement).not.toBe(input);
  });

  describe('around a child which suspends in a transition', () => {
    function setup(content: (child: Component.Node) => Component.Node) {
      const loaded = mockPromise<string>();

      class Loads extends Component {
        value = set(() => loaded);

        render() {
          return <b>{this.value}</b>;
        }
      }

      class Nav extends Model {
        page = 'home';
      }

      function Page() {
        return Nav.get().page == 'next' ? content(<Loads />) : <p>home</p>;
      }

      class App extends Component {
        nav = new Nav();
        fallback = <i>loading</i>;

        render() {
          return <Page />;
        }
      }

      const [app, root] = mount(App, {}, attached());

      pending(() => (app.nav.page = 'next'));

      return { loaded, root };
    }

    it('will attach a ref once the element is on the page', async () => {
      const ref = vi.fn((node: Element | null) => node?.isConnected);
      const { loaded, root } = setup((child) => <div ref={ref}>{child}</div>);

      await flushMicrotasks();
      loaded.resolve('ready');
      await until(() => expect(root.textContent).toBe('ready'));

      expect(ref).toHaveBeenCalledTimes(1);
      expect(ref).toHaveBeenCalledWith(root.querySelector('div'));
      expect(ref).toHaveReturnedWith(true);
    });

    it('will focus an autofocus element once it is on the page', async () => {
      const { loaded, root } = setup((child) => <div><input autofocus />{child}</div>);

      await flushMicrotasks();
      loaded.resolve('ready');
      await until(() => expect(root.textContent).toBe('ready'));

      expect(document.activeElement).toBe(root.querySelector('input'));
    });
  });

  it('will restore a controlled value when a write is rejected', async () => {
    class Name extends Component {
      name = 'abc';

      render() {
        return (
          <input
            value={this.name}
            onInput={(event) => {
              const next = event.currentTarget.value;
              if (next.length <= 3) this.name = next;
            }}
          />
        );
      }
    }

    const root = place(<Name />, attached());
    const input = root.querySelector('input')!;

    input.value = 'abcd';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flushMicrotasks();
    expect(input.value).toBe('abc');

    input.value = 'ab';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flushMicrotasks();
    expect(input.value).toBe('ab');
  });

  it('will restore a controlled value inside a shadow root', async () => {
    const shadow = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });

    render(<input value="fixed" onInput={() => {}} />, shadow);

    const input = shadow.querySelector('input')!;

    input.value = 'typed';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await flushMicrotasks();

    expect(input.value).toBe('fixed');
  });

  it('will not touch a controlled value the handler accepted', async () => {
    let writes = 0;

    class Name extends Component {
      name = 'hello';

      render() {
        return <input value={this.name} onInput={(event) => (this.name = event.currentTarget.value)} />;
      }
    }

    const root = place(<Name />, attached());
    const input = root.querySelector('input')!;
    const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!;

    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => descriptor.get!.call(input),
      set: (value) => {
        writes++;
        descriptor.set!.call(input, value);
      }
    });

    input.value = 'hel!lo';
    writes = 0;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flushMicrotasks();

    expect(input.value).toBe('hel!lo');
    expect(writes).toBe(0);
  });

  describe('with a deferred write', () => {
    const loaded = new WeakSet<Promise<void>>();
    const flushTasks = () => new Promise((resolve) => setTimeout(resolve, 5));

    class Filter extends Component {
      text = 'ab';
      accept = true;
      ready?: Promise<void> = undefined;

      type = (event: { currentTarget: HTMLInputElement }) => {
        const { value } = event.currentTarget;
        if (this.accept) void pending(() => void (this.text = value));
      };

      render() {
        return <><input value={this.text} onInput={this.type} /><this.Results /></>;
      }

      Results() {
        const { text, ready } = this;
        if (ready && !loaded.has(ready)) throw ready;
        return <p>{text}</p>;
      }
    }

    function mounted(content?: Component.Node) {
      const filter = Filter.new();
      const root = place(content || filter, attached());
      const input = root.querySelector('input')!;
      const { get, set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!;
      const writes: string[] = [];

      Object.defineProperty(input, 'value', {
        configurable: true,
        get: () => get!.call(input),
        set: (value) => {
          writes.push(value);
          set!.call(input, value);
        }
      });

      const type = async (letter: string, at = 0) => {
        set!.call(input, input.value.slice(0, at) + letter + input.value.slice(at));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await flushMicrotasks();
      };

      return { filter, input, type, writes, shown: () => root.querySelector('p')!.textContent };
    }

    it('will leave what was typed alone until the write renders', async () => {
      const { input, shown, type, writes } = mounted();

      await type('x');
      expect(shown()).toBe('ab');
      expect(input.value).toBe('xab');

      await flushTasks();
      expect(shown()).toBe('xab');
      expect(writes).toEqual([]);
    });

    it('will leave it alone beside an mvc from before it noted a deferred write', async () => {
      const { filter, input, type } = mounted();
      const { type: write } = filter;

      filter.type = (event) => {
        write(event);
        delete (globalThis as any)[Symbol.for('@expressive/mvc#pending')];
      };

      await flushTasks();
      await type('x');
      await flushTasks();
      expect(input.value).toBe('xab');
    });

    it('will keep letters typed while the render is held', async () => {
      const { filter, input, shown, type, writes } = mounted();
      const loading = mockPromise<void>();

      for (const letter of 'zyx') {
        void pending(() => void (filter.ready = loading));
        await type(letter);
        await flushTasks();
      }

      filter.accept = false;
      await type('!');
      expect(shown()).toBe('ab');
      expect(input.value).toBe('!xyzab');

      loaded.add(loading);
      loading.resolve();
      await flushTasks();

      expect(shown()).toBe('xyzab');
      expect(writes).toEqual(['xyzab']);
    });

    it.each([
      ['beside it', false],
      ['its component reads', true]
    ])('will restore refused text at once while a load %s is held', async (_, read) => {
      const loading = mockPromise<void>();

      class Search extends Model {
        query = '';
      }

      const search = Search.new();

      class Digits extends Component {
        text = '';
        search = search;

        type = (event: { currentTarget: HTMLInputElement }) => {
          const { value } = event.currentTarget;

          if (/\D/.test(value)) return;
          this.text = value;
          void pending(() => void (search.query = value));
        };

        render() {
          return <input value={this.text} onInput={this.type} title={read ? this.search.query : ''} />;
        }
      }

      class Results extends Component {
        search = search;

        render() {
          const { query } = this.search;
          if (query && !loaded.has(loading)) throw loading;
          return <p>{query}</p>;
        }
      }

      const { input, shown, type } = mounted(<><Digits /><Results /></>);

      for (const [letter, value] of [['1', '1'], ['a', '1'], ['2', '12'], ['b', '12']]) {
        await type(letter, 9);
        expect(input.value).toBe(value);
        await flushTasks();
        expect(input.value).toBe(value);
        expect(shown()).toBe('');
      }

      loaded.add(loading);
      loading.resolve();
      await flushTasks();

      expect(shown()).toBe('12');
      expect(input.value).toBe('12');
    });

    it('will keep a letter typed after going back to the value shown', async () => {
      const { filter, input, type } = mounted();

      void pending(() => void (filter.ready = new Promise(() => {})));
      await type('x');
      await flushTasks();

      input.value = 'ab';
      await type('');
      await flushTasks();
      await type('y');
      await flushTasks();

      expect(input.value).toBe('yab');
    });

    it('will leave what was typed in a field given its value by another component', async () => {
      const Field = (props: { value: string; onInput: Filter['type'] }) => <input {...props} />;

      class Wrapped extends Filter {
        render() {
          return <><Field value={this.text} onInput={this.type} /><this.Results /></>;
        }
      }

      const { input, shown, type, writes } = mounted(Wrapped.new());

      await type('x');
      expect(input.value).toBe('xab');
      await flushTasks();
      expect(shown()).toBe('xab');
      expect(writes).toEqual([]);
    });

    describe('where a component around the field has an unrelated render to come', () => {
      async function around({ urgent, ready }: { urgent?: boolean; ready?: boolean } = {}) {
        const loading = mockPromise<void>();

        if (ready) loaded.add(loading);

        class Page extends Component {
          text = 'ab';
          other = '';

          type = (event: { currentTarget: HTMLInputElement }) => {
            const { value } = event.currentTarget;
            if (value.includes('!')) return;
            if (urgent) this.text = value;
            else void pending(() => void (this.text = value));
          };

          render() {
            const { text, type, other } = this;
            if (other && !loaded.has(loading)) throw loading;
            return <Field value={text} onInput={type} />;
          }
        }

        const Field = (props: { value: string; onInput: Page['type'] }) => <input {...props} />;

        const page = Page.new();
        const field = mounted(page);

        void pending(() => void (page.other = 'x'));
        for (let turn = 0; turn < 5; turn++) await Promise.resolve();

        const load = async () => {
          loaded.add(loading);
          loading.resolve();
          await flushTasks();
        };

        return { ...field, load };
      }

      it('will put back refused text', async () => {
        const { input, type } = await around({ urgent: true });

        await type('!');
        expect(input.value).toBe('ab');
      });

      it('will leave text accepted into a deferred write', async () => {
        const { input, load, type } = await around();

        for (const [letter, value] of [['x', 'xab'], ['y', 'yxab'], ['!', '!yxab']]) {
          await type(letter);
          await flushTasks();
          expect(input.value).toBe(value);
        }

        await load();
        expect(input.value).toBe('yxab');
      });

      it('will not write accepted text to the field again, which moves the caret', async () => {
        const { input, type, writes } = await around({ ready: true });

        await type('x');
        await flushTasks();
        expect(input.value).toBe('xab');
        expect(writes).toEqual([]);
      });
    });

    it('will leave a checkbox and a select as chosen until the write renders', async () => {
      class Choice extends Component {
        on = false;
        pick = 'a';

        render() {
          const { on, pick } = this;

          return (
            <>
              <input type="checkbox" checked={on} onChange={(event) => { const { checked } = event.currentTarget; void pending(() => void (this.on = checked)); }} />
              <input type="checkbox" checked={on} onChange={() => {}} />
              <select value={pick} onChange={(event) => { const { value } = event.currentTarget; void pending(() => void (this.pick = value)); }}>
                <option value="a" />
                <option value="b" />
              </select>
            </>
          );
        }
      }

      const choice = Choice.new();
      const root = place(choice, attached());
      const [box, refused] = root.querySelectorAll('input');
      const select = root.querySelector('select')!;
      const change = async (element: HTMLElement) => {
        element.dispatchEvent(new Event('change', { bubbles: true }));
        await flushMicrotasks();
      };

      refused.checked = true;
      await change(refused);
      expect(refused.checked).toBe(false);

      box.checked = true;
      await change(box);
      select.value = 'b';
      await change(select);
      expect([choice.on, box.checked, choice.pick, select.value]).toEqual([true, true, 'b', 'b']);

      await flushTasks();
      expect([box.checked, refused.checked, select.value]).toEqual([true, true, 'b']);
    });

    it('will restore a write refused after one', async () => {
      const { filter, input, type } = mounted();

      await type('x');
      await flushTasks();
      filter.accept = false;
      await type('!');

      expect(input.value).toBe('xab');
    });
  });

  describe('with a navigation yet to apply its work', () => {
    const LATEST = Symbol.for('@expressive/url#latest');
    const turn = () => new Promise((resolve) => setTimeout(resolve, 5));

    afterEach(() => void delete (globalThis as any)[LATEST]);

    function setup() {
      let begin: () => { at: number; done: Promise<void> };

      class Filter extends Component {
        text = 'ab';

        render() {
          return <input value={this.text} onInput={() => void Object.assign(globalThis, { [LATEST]: begin() })} />;
        }
      }

      const filter = Filter.new();
      const input = place(filter, attached()).querySelector('input')!;

      const navigate = (at?: number) => {
        const done = mockPromise<void>();
        begin = () => ({ at: at ?? performance.now(), done });
        return done;
      };

      const type = async (letter: string) => {
        input.value += letter;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await turn();
      };

      return { filter, input, navigate, type };
    }

    it('will leave the field as typed until it lands', async () => {
      const { filter, input, navigate, type } = setup();
      const done = navigate();

      await type('c');
      expect(input.value).toBe('abc');

      filter.text = 'abc';
      done.resolve();
      await turn();
      expect(input.value).toBe('abc');
    });

    it('will put the field back where it settles with another value', async () => {
      const { input, navigate, type } = setup();
      const done = navigate();

      await type('c');
      done.resolve();
      await turn();
      expect(input.value).toBe('ab');
    });

    it('will wait on one which overtook it', async () => {
      const { input, navigate, type } = setup();
      const first = navigate();

      await type('c');
      const second = navigate();
      await type('d');
      first.resolve();
      await turn();
      expect(input.value).toBe('abcd');

      second.resolve();
      await turn();
      expect(input.value).toBe('ab');
    });

    it('will not wait on one begun before the event', async () => {
      const { input, navigate, type } = setup();

      navigate(performance.now());
      await turn();
      await type('c');
      expect(input.value).toBe('ab');
    });
  });

  it('will restore after the event a controlled handler listens to', async () => {
    class Form extends Component {
      agreed = false;
      text = 'a';

      render() {
        const { agreed, text } = this;

        return (
          <>
            <input type="checkbox" checked={agreed} onChange={(event) => (this.agreed = event.currentTarget.checked)} />
            <input value={text} onChange={(event) => (this.text = event.currentTarget.value)} />
          </>
        );
      }
    }

    const root = place(<Form />, attached());
    const [box, field] = root.querySelectorAll('input');

    box.checked = true;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await flushMicrotasks();
    box.dispatchEvent(new Event('change', { bubbles: true }));
    await flushMicrotasks();
    expect(box.checked).toBe(true);

    field.value = 'ab';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await flushMicrotasks();
    expect(field.value).toBe('ab');

    field.dispatchEvent(new Event('change', { bubbles: true }));
    await flushMicrotasks();
    expect(field.value).toBe('ab');
  });

  it('will keep a controlled field without a handler on its value', async () => {
    const root = place(<><input value="fixed" /><input type="checkbox" checked={false} /><input /><input type="range" value={150} max={200} /><select value="b"><option value="a" /><option value="b" /></select></>, attached());
    const [text, box, free, range] = root.querySelectorAll('input');
    const select = root.querySelector('select')!;

    expect(range.value).toBe('150');
    expect(select.value).toBe('b');

    select.value = 'a';
    select.dispatchEvent(new Event('change', { bubbles: true }));

    free.value = 'free';
    free.dispatchEvent(new Event('input', { bubbles: true }));

    text.value = 'typed';
    text.dispatchEvent(new Event('input', { bubbles: true }));
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    await flushMicrotasks();

    expect(text.value).toBe('fixed');
    expect(box.checked).toBe(false);
    expect(free.value).toBe('free');
    expect(select.value).toBe('b');
  });
});

describe('styles', () => {
  const warn = mockWarn();

  it('will warn for a flag that matches no rule', () => {
    function Badge() {
      return <i _smal />;
    }

    style(Badge, { _small: { color: 'red' } });
    place(<Badge />);

    expect(warn.mock.calls).toEqual([['"_smal" matches no rule in Badge. Did you mean "_small"?']]);
  });

  it('will throw for a subcomponent key on an element', () => {
    function Card() {
      return <div {...{ _Title: true }} />;
    }

    expect(() => place(<Card />)).toThrow('"_Title" is reserved for subcomponents in style() maps.');
  });

  it('will keep the author of children through an unstyled wrapper', () => {
    function Wrap({ children }: { children?: Component.Node }) {
      return <div>{children}</div>;
    }

    function Author() {
      return <Wrap><p _note /></Wrap>;
    }

    style(Author, { _note: { color: 'green' } });

    expect(place(<Author />).querySelector('p')!.className).toBe('Author_note');
  });
});

describe('svg', () => {
  it('will render SVG, fragments and primitive updates', async () => {
    class Shapes extends Component {
      count: number | bigint = 1;

      render() {
        return (
          <>
            text:{this.count}
            <label htmlFor="shape">shape</label>
            <svg viewBox="0 0 10 10" {...({ focusable: true } as any)}>
              <circle
                {...({ class: 'legacy' } as any)}
                className="shape"
                cx={5}
                cy={5}
                r={4}
                style={['active', { opacity: 0.5 }]}
              />
            </svg>
            {false}
          </>
        );
      }
    }

    const [shapes, root] = mount(Shapes);

    expect(root.textContent).toBe('text:1shape');
    expect(root.querySelector('circle')?.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(root.querySelector('circle')?.getAttribute('class')).toBe('shape active');
    expect((root.querySelector('circle') as SVGCircleElement).style.opacity).toBe('0.5');
    expect(root.querySelector('label')?.getAttribute('for')).toBe('shape');
    expect(root.querySelector('svg')?.getAttribute('focusable')).toBe('');

    shapes.count = 2n;
    await flushMicrotasks();
    expect(root.textContent).toBe('text:2shape');
  });
});


describe('behind a boundary', () => {
  it('will attach refs and autofocus of content rendered behind a fallback once it shows', async () => {
    const loaded = mockPromise<string>();
    const ref = vi.fn((node: Element | null) => node?.isConnected);

    class Page extends Component {
      value = set(() => loaded);

      render() {
        return <div ref={ref}><input autofocus />{this.value}</div>;
      }
    }

    class Nav extends Model {
      page = 'home';
    }

    function Swap() {
      return Nav.get().page == 'next' ? <Page /> : <p>home</p>;
    }

    class App extends Component {
      nav = new Nav();
      fallback = <i>loading</i>;

      render() {
        return <Swap />;
      }
    }

    const [app, root] = mount(App, {}, attached());

    app.nav.page = 'next';
    await flushMicrotasks();
    loaded.resolve('ready');
    await until(() => expect(root.textContent).toBe('ready'));

    expect(ref).toHaveBeenCalledTimes(1);
    expect(ref).toHaveReturnedWith(true);
    expect(document.activeElement).toBe(root.querySelector('input'));
  });

  it('will mount staged transition content once it is in the document', async () => {
    const seen: string[] = [];
    const connected = () => !!document.querySelector('#chart');

    class Nav extends Model {
      page = 'a';
    }

    class Chart extends Component {
      protected new() {
        this.get(() => void seen.push(`effect ${connected()}`));
      }

      render() {
        return <div id="chart" ref={(node) => node && seen.push(`ref ${connected()}`)} />;
      }
    }

    function Page() {
      return <section><Chart /></section>;
    }

    function Swap() {
      return Nav.get().page == 'b' ? <Page /> : null;
    }

    class App extends Component {
      nav = new Nav();

      render() {
        return <Swap />;
      }
    }

    const [app] = mount(App, {}, attached());

    pending(() => (app.nav.page = 'b'));
    await until(() => expect(seen).toEqual(['ref true', 'effect true']));
  });

  it('will attach only the latest ref given while hidden', async () => {
    const [Lazy, loaded] = lazy();
    const first = vi.fn();
    const second = vi.fn();

    class Slot extends Model {
      ref?: (node: Element | null) => void = undefined;
    }

    function Target() {
      const { ref } = Slot.get();
      return ref ? <section ref={ref} /> : null;
    }

    class App extends Component {
      slot = new Slot();
      fallback = <i>loading</i>;

      render() {
        return <><Target /><Lazy /></>;
      }
    }

    const [app, root] = mount(App);

    app.slot.ref = first;
    await flushMicrotasks();
    app.slot.ref = second;
    await flushMicrotasks();
    loaded.resolve(() => <span>ready</span>);
    await flushMicrotasks();

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith(root.querySelector('section'));
  });

  it('will attach a ref in portal content added while hidden', async () => {
    const [Lazy, loaded] = lazy();
    const target = document.body.appendChild(document.createElement('aside'));
    const ref = { current: null as HTMLElement | null };

    class App extends Component {
      fallback = <i>loading</i>;
      extra = false;

      render() {
        return <><Portal into={target}><b>modal</b>{this.extra && <u ref={ref} />}</Portal><Lazy /></>;
      }
    }

    const [app] = mount(App);

    app.extra = true;
    await flushMicrotasks();
    expect(ref.current).toBe(null);

    loaded.resolve(() => <span>ready</span>);
    await flushMicrotasks();
    expect(ref.current).toBe(target.querySelector('u'));
    expect(ref.current!.isConnected).toBe(true);
  });

  it('will create SVG content resolved while its boundary is hidden', async () => {
    const [Lazy, loaded] = lazy();

    class Chart extends Component {
      render() {
        return <Lazy />;
      }
    }

    const root = place(<svg><Chart /><foreignObject><div /></foreignObject></svg>);

    loaded.resolve(() => <circle r="1" />);
    await flushMicrotasks();
    expect(root.querySelector('circle')!.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(root.querySelector('div')!.namespaceURI).toBe('http://www.w3.org/1999/xhtml');
  });
});
