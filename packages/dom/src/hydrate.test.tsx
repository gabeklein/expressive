import { describe, expect, it, vi } from 'vitest';

import { Component, set } from '@expressive/mvc';

import { within } from '@expressive/jsx';

import { hydrate, Portal, render, style } from './index';
import { renderToString } from './server';
import { hydration } from './hydrate';
import { dom } from './host';
import { attached, flushMicrotasks, mockPromise } from '../test.setup';

async function served(node: () => any) {
  const { html } = await renderToString(node());
  const root = attached();

  root.innerHTML = html;
  return root;
}

function rendered(node: any) {
  const root = document.createElement('main');
  const unmount = render(node, root);
  const html = root.innerHTML;

  unmount();
  return html;
}

describe('hydrate', () => {
  it('will adopt the server markup in place and bring it to life', async () => {
    class Counter extends Component {
      count = 0;

      render() {
        const { count, is } = this;

        return (
          <section>
            <h1 title="count">Count is {count}</h1>
            <button onClick={() => is.count++}>{''}add</button>
            {[<i key="a">a</i>, <i key="b">b</i>]}
          </section>
        );
      }
    }

    style(Counter, { _h1: { color: 'red' } });

    const root = await served(() => <Counter />);
    const heading = root.querySelector('h1')!;
    const text = heading.firstChild!;

    expect(heading.className).toMatch(/^Counter_h1-\w+$/);

    const unmount = hydrate(<Counter />, root);

    expect(root.innerHTML).toBe(rendered(<Counter />));
    expect(root.querySelector('h1')).toBe(heading);
    expect(heading.firstChild).toBe(text);
    expect(heading.className).toBe('Counter_h1');

    root.querySelector('button')!.click();
    await flushMicrotasks();

    expect(heading.textContent).toBe('Count is 1');
    expect(root.querySelector('h1')).toBe(heading);

    unmount();
    expect(root.innerHTML).toBe('');
  });

  it('will replace what differs and drop markup the client does not render', async () => {
    const root = await served(() => (
      <div>
        <p>old</p>
        <b>stale</b>
        tail
      </div>
    ));
    const paragraph = root.querySelector('p')!;
    const client = (
      <div>
        <p>new</p>
        <span>{''}fresh</span>
      </div>
    );

    hydrate(client, root);

    expect(root.innerHTML).toBe(rendered(client));
    expect(root.querySelector('p')).toBe(paragraph);
  });

  it('will keep a suspended subtree on screen, then adopt it once it renders', async () => {
    const data = mockPromise<string>();

    class Post extends Component {
      body = set(() => data);

      render() {
        return <article>{this.body}</article>;
      }
    }

    class Page extends Component {
      fallback = <p>loading</p>;

      render() {
        return <main><Post /></main>;
      }
    }

    const root = document.body.appendChild(document.createElement('div'));
    root.innerHTML = '<!--fragment--><!--component--><main><!--component--><article>hello</article><!--/component--></main><!--/component--><!--/fragment-->';

    const article = root.querySelector('article')!;

    hydrate(<Page />, root);
    await flushMicrotasks();

    expect(root.textContent).toBe('hello');
    expect(root.querySelector('article')).toBe(article);

    data.resolve('hello');
    await flushMicrotasks();

    expect(root.querySelector('article')).toBe(article);
    expect(root.innerHTML).toContain('<article>hello</article>');
    expect(root.textContent).toBe('hello');
  });

  it('will adopt suspended markup holding a hoisted head element once it renders', async () => {
    const data = mockPromise<string>();

    class Lazy extends Component {
      value = set(() => data);

      render() {
        return <><title>Page</title><h1>{this.value}</h1></>;
      }
    }

    const root = document.body.appendChild(document.createElement('div'));
    root.innerHTML = '<!--fragment--><!--component--><!--fragment--><!--portal--><h1>ok</h1><!--/fragment--><!--/component--><!--/fragment-->';
    const heading = root.querySelector('h1');

    const unmount = hydrate(<Lazy />, root);

    data.resolve('ok');
    await flushMicrotasks();

    expect(root.querySelector('h1')).toBe(heading);
    expect(document.title).toBe('Page');

    unmount();
  });

  it('will keep suspended markup without any boundary, and drop what no longer renders after', async () => {
    const data = mockPromise<string>();

    class Lazy extends Component {
      value = set(() => data);

      render() {
        return <b>{this.value}</b>;
      }
    }

    const root = document.body.appendChild(document.createElement('div'));
    root.innerHTML = '<!--fragment--><!--component--><b>ok</b><i>gone</i><!--/component--><!--/fragment-->';

    hydrate(<Lazy />, root);
    expect(root.textContent).toBe('okgone');

    data.resolve('ok');
    await flushMicrotasks();

    expect(root.innerHTML).toBe('<!--fragment--><!--component--><b>ok</b><!--/component--><!--/fragment-->');
  });

  it('will adopt portal markers and hoist head elements fresh', async () => {
    const node = () => (
      <div>
        <title>Hydrated</title>
        <Portal into="body"><aside>away</aside></Portal>
      </div>
    );
    const root = await served(node);
    const markers = [...root.querySelector('div')!.childNodes];

    const unmount = hydrate(node(), root);

    expect([...root.querySelector('div')!.childNodes]).toEqual(markers);
    expect(document.title).toBe('Hydrated');
    expect(document.body.lastElementChild!.textContent).toBe('away');

    unmount();
  });

  it('will mend a range of another kind without sharing its end', async () => {
    const Fn = () => <p>fn</p>;

    class Child extends Component {
      render() {
        return <p>child</p>;
      }
    }

    let client = false;

    class App extends Component {
      show = true;

      render() {
        return this.show ? client ? <Child /> : <Fn /> : <i>none</i>;
      }
    }

    let app!: App;
    const root = await served(() => <App />);

    client = true;
    hydrate(<App is={(x: App) => { app = x; }} />, root);
    expect(root.innerHTML).toBe(rendered(<App />));

    app.show = false;
    await flushMicrotasks();
    expect(root.innerHTML).toBe('<!--fragment--><!--component--><i>none</i><!--/component--><!--/fragment-->');
  });

  it('will not claim past a resumed range, and show a fallback for one the server lacked', async () => {
    const data = mockPromise<string>();

    class Widget extends Component {
      value = set(() => data);
      fallback = <i>wait</i>;

      render() {
        return <div>{this.value}</div>;
      }
    }

    let client = false;
    const node = () => <main>{client && <Widget />}<div>footer</div></main>;
    const root = await served(node);
    const footer = root.querySelector('div')!;

    client = true;
    hydrate(node(), root);
    expect(root.textContent).toBe('waitfooter');

    data.resolve('widget');
    await flushMicrotasks();
    expect(root.innerHTML).toBe('<!--fragment--><main><!--component--><div>widget</div><!--/component--><div>footer</div></main><!--/fragment-->');
    expect(root.querySelectorAll('div')[1]).toBe(footer);
  });

  it('will clear a kept range that resolves to nothing', async () => {
    const data = mockPromise<null>();

    class Widget extends Component {
      value = set(() => data);

      render() {
        return this.value;
      }
    }

    const root = attached();

    root.innerHTML = '<!--fragment--><!--component--><b>stale</b><!--/component--><!--/fragment-->';
    hydrate(<Widget />, root);
    expect(root.textContent).toBe('stale');

    data.resolve(null);
    await flushMicrotasks();
    expect(root.innerHTML).toBe('<!--fragment--><!--component--><!--/component--><!--/fragment-->');
  });

  it('will show a catch fallback for a render that fails on the client', async () => {
    let fail = false;

    class Profile extends Component {
      render() {
        if (fail) throw new Error('boom');
        return <p>a</p>;
      }
    }

    class Page extends Component {
      fallback = <i>oops</i>;

      catch() {
        return new Promise<void>(() => {});
      }

      render() {
        return <Profile />;
      }
    }

    const root = await served(() => <Page />);

    fail = true;
    hydrate(<Page />, root);
    expect(root.textContent).toBe('oops');
  });

  it('will keep a portal into the hydrated root working', async () => {
    class App extends Component {
      items = ['a'];

      render() {
        return (
          <section>
            <div id="modal" />
            <Portal into="#modal">{this.items.map((item) => <i key={item}>{item}</i>)}</Portal>
          </section>
        );
      }
    }

    let app!: App;
    const root = await served(() => <App />);

    hydrate(<App is={(x: App) => { app = x; }} />, root);
    expect(root.querySelector('#modal')!.textContent).toBe('a');

    app.items = ['a', 'b'];
    await flushMicrotasks();
    expect(root.querySelector('#modal')!.textContent).toBe('ab');
  });

  it('will drop server children and attributes the client does not render', () => {
    const root = attached();

    root.innerHTML = '<!--fragment--><ul class="stale" title="x" style="color: red;"><li>a</li></ul><!--/fragment-->';
    hydrate(<ul data-n={1}>{[]}</ul>, root);
    expect(root.innerHTML).toBe('<!--fragment--><ul data-n="1"></ul><!--/fragment-->');
  });

  it('will not rewrite matching attributes or move focus', async () => {
    const node = () => <><img src="/a.png" /><input autoFocus /><input /></>;
    const root = await served(node);
    const image = root.querySelector('img')!;
    const other = root.querySelectorAll('input')[1];
    const write = vi.spyOn(image, 'src', 'set');

    other.focus();
    hydrate(node(), root);

    expect(write).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(other);
  });

  it('will keep text a textarea or raw markup carries, and a default value', async () => {
    const node = () => (
      <form>
        <textarea defaultValue="typed" />
        <div dangerouslySetInnerHTML={{ __html: '<b>raw</b>' }} />
        <input defaultValue="x" />
      </form>
    );
    const root = await served(node);

    hydrate(node(), root);
    expect(root.querySelector('textarea')!.value).toBe('typed');
    expect(root.querySelector('div')!.innerHTML).toBe('<b>raw</b>');
    expect(root.querySelector('input')!.getAttribute('value')).toBe('x');
  });

  it('will not close a range on the end of the one resuming around it', () => {
    const root = document.createElement('div');

    root.innerHTML = '<!--component--><!--component--><!--/component-->';

    const [from, , to] = [...root.childNodes];
    const [, end] = within({ host: dom, container: root, target: document }, () => hydration.hydrating(root, () => hydration.adoptRange(root, to, 'component'), from, to));

    expect(end).not.toBe(to);
  });

  it('will not apply server rules to a client class of the same name', async () => {
    const Card = style(Object.assign(() => <p>card</p>, { displayName: 'Card' }), { marginTop: '3px' });
    const Other = style(Object.assign(() => <b>other</b>, { displayName: 'Card' }), { color: 'blue' });
    const { html, css } = await renderToString(<Card />);
    const sheet = document.head.appendChild(document.createElement('style'));

    sheet.textContent = css;

    const server = [...sheet.sheet!.cssRules] as CSSStyleRule[];
    const early = document.body.appendChild(document.createElement('div'));
    const root = attached();

    render(<Other />, early);
    root.innerHTML = html;
    hydrate(<Card />, root);

    const other = early.querySelector('b')!;

    expect(server.length).toBe(1);
    expect(server.some((rule) => other.matches(rule.selectorText))).toBe(false);

    sheet.remove();
  });

  it('will keep the order of a server sheet after the browser refuses a rule', async () => {
    const Knob = (props: { hot?: boolean }) => <b _hot={props.hot}>knob</b>;
    const Dial = (props: { hot?: boolean }) => <Knob _accent hot={props.hot} />;

    style(Knob, { color: 'red', _hot: { '::-moz-focus-inner': { opacity: 0 }, ':focus': { color: 'green' } } });
    style(Dial, { _accent: { color: 'blue' } });

    const { css } = await renderToString(<Dial />);
    const page = document.implementation.createHTMLDocument();
    const element = page.head.appendChild(page.createElement('style'));

    element.textContent = css;

    const sheet = element.sheet!;
    const { insertRule } = sheet;

    vi.spyOn(sheet, 'insertRule').mockImplementation((rule, index) => {
      if (rule.includes('-moz-')) throw new DOMException('Failed to parse the rule.', 'SyntaxError');
      return insertRule.call(sheet, rule, index);
    });

    render(<Dial hot />, page.body.appendChild(page.createElement('div')));

    expect([...sheet.cssRules].map((rule) => /color: (\w+)/.exec(rule.cssText)![1])).toEqual(['red', 'green', 'blue']);
  });

  it('will adopt inlined markup, keeping only its own inline style', async () => {
    function Box() {
      return <p style={{ marginTop: 2 }}>box</p>;
    }

    style(Box, { color: 'red' });

    const { html } = await renderToString(<Box />, { inline: true });
    const root = attached();

    root.innerHTML = html;

    const box = root.querySelector('p')!;

    expect(box.getAttribute('style')).toBe('color: red; margin-top: 2px;');

    hydrate(<Box />, root);
    expect(root.querySelector('p')).toBe(box);
    expect(box.className).toBe('Box');
    expect(box.getAttribute('style')).toBe('margin-top: 2px;');
  });

  it('will keep server markup through a second suspension on resume', async () => {
    const first = mockPromise<string>();
    const second = mockPromise<string>();

    class Pair extends Component {
      a = set(() => first);
      b = set(() => second);

      render() {
        return <b>{this.a}{this.b}</b>;
      }
    }

    const root = attached();

    root.innerHTML = '<!--fragment--><!--component--><b>xy</b><!--/component--><!--/fragment-->';

    const bold = root.querySelector('b')!;

    hydrate(<Pair />, root);

    first.resolve('x');
    await flushMicrotasks();
    expect(root.querySelector('b')).toBe(bold);
    expect(bold.textContent).toBe('xy');

    second.resolve('y');
    await flushMicrotasks();
    expect(root.querySelector('b')).toBe(bold);
    expect(bold.textContent).toBe('xy');
  });

  it('will keep nodes a ref adds while hydrating', async () => {
    const node = () => <section ref={(el) => { el?.appendChild(document.createElement('canvas')); }} />;
    const root = await served(node);

    hydrate(node(), root);
    expect(root.querySelector('section > canvas')).not.toBeNull();
  });

  it('will replace an interpolated title and wait for a stylesheet to load', async () => {
    const node = () => <div><title>Post {3} | Site</title><link rel="stylesheet" href="data:text/css," /></div>;
    const { head, html } = await renderToString(node());
    const root = attached();

    document.head.insertAdjacentHTML('afterbegin', head);
    root.innerHTML = html;

    const unmount = hydrate(node(), root);

    expect(document.head.querySelectorAll('title').length).toBe(1);
    expect(document.title).toBe('Post 3 | Site');

    const links = document.head.querySelectorAll('link[rel=stylesheet]');

    expect(links.length).toBe(2);
    links[1].dispatchEvent(new Event('load'));
    expect(document.head.querySelectorAll('link[rel=stylesheet]').length).toBe(1);

    unmount();
    expect(document.head.querySelector('title, link[rel=stylesheet]')).toBeNull();
  });

  it('will keep the option a server select marked', async () => {
    const node = () => <select {...{ defaultValue: 'b' } as any}><option>a</option><option>b</option></select>;
    const root = await served(node);
    const select = root.querySelector('select')!;

    expect(select.value).toBe('b');
    hydrate(node(), root);
    expect(select.value).toBe('b');
  });

  it('will adopt markup below html and body elements, and the head they came with', async () => {
    const Icons = () => <link rel="icon" href="/i.svg" />;
    const Page = () => <><title>Page</title><h1>hi</h1></>;
    const App = () => (
      <html lang="en" className="app">
        <head><title>Site</title><Icons /></head>
        <body><main><Page /></main></body>
      </html>
    );
    const { html, head } = await renderToString(<App />, { shell: true });
    const root = attached();

    root.innerHTML = html;
    document.head.innerHTML = head;
    document.documentElement.className = 'app';

    const main = root.querySelector('main');
    const unmount = hydrate(<App />, root);

    expect(root.querySelector('main')).toBe(main);
    expect(root.innerHTML).toBe(html);
    expect(document.head.innerHTML.replace(/<!--.*?-->/g, '')).toBe(head);
    expect(document.documentElement.lang).toBe('en');

    unmount();
    expect(document.head.innerHTML).toBe('');
    expect(document.documentElement.hasAttribute('lang')).toBe(false);
    expect(document.documentElement.hasAttribute('class')).toBe(false);
  });

  it('will take a stylesheet from the server and drop it with the page, though the head changes before it loads', async () => {
    class Page extends Component {
      title = 'a';
      render() { return <><link rel="stylesheet" href="data:text/css," /><title>{this.title}</title></>; }
    }

    let page!: Page;
    const App = () => <Page is={(is) => void (page = is)} />;
    const { html, head } = await renderToString(<App />);
    const root = attached();

    root.innerHTML = html;
    document.head.innerHTML = head;

    const unmount = hydrate(<App />, root);
    const sheets = () => document.head.querySelectorAll('link');

    page.title = 'b';
    await flushMicrotasks();
    expect(sheets()).toHaveLength(2);

    sheets().forEach((each) => each.dispatchEvent(new Event('load')));
    expect(sheets()).toHaveLength(1);

    unmount();
    expect(sheets()).toHaveLength(0);
  });

  it('will drop what the server wrote on the document once nothing says it', async () => {
    class Layout extends Component {
      tone?: string = 'red';
      name?: string = 'site';
      render() { return <html data-tone={this.tone} data-theme="light" className={this.name}><i /></html>; }
    }

    let layout!: Layout;
    const App = () => <Layout is={(is) => void (layout = is)} />;
    const { html } = await renderToString(<App />, { shell: true });
    const root = attached();
    const { documentElement: to } = document;

    root.innerHTML = html;
    to.dataset.tone = 'red';
    to.dataset.theme = 'dark';
    to.className = 'site early';

    const unmount = hydrate(<App />, root);

    expect([to.className, to.dataset.theme]).toEqual(['site early', 'light']);

    layout.tone = layout.name = undefined;
    await flushMicrotasks();
    expect([to.hasAttribute('data-tone'), to.className]).toEqual([false, 'early']);

    unmount();
    expect([to.className, to.dataset.theme]).toEqual(['early', 'dark']);
    to.removeAttribute('class');
    to.removeAttribute('data-theme');
  });

  it('will drop a stylesheet from the server where the page leaves before it loads', async () => {
    const App = () => <link rel="stylesheet" href="data:text/css," />;
    const { html, head } = await renderToString(<App />);
    const root = attached();

    root.innerHTML = html;
    document.head.innerHTML = head;

    const unmount = hydrate(<App />, root);

    expect(document.head.querySelectorAll('link')).toHaveLength(2);
    unmount();
    expect(document.head.querySelectorAll('link')).toHaveLength(0);
  });

  it('will replace the server copy of a head element', async () => {
    const node = () => <div><title>Page</title><meta name="description" content="about" /></div>;
    const { head, html } = await renderToString(node());
    const root = attached();

    document.head.insertAdjacentHTML('afterbegin', head);
    root.innerHTML = html;

    const unmount = hydrate(node(), root);

    expect(document.head.querySelectorAll('title, meta[name=description]').length).toBe(2);
    expect(document.title).toBe('Page');

    unmount();
    expect(document.head.querySelector('title, meta[name=description]')).toBeNull();
  });

  it('will mend markup missing a closing marker or holding a foreign one', () => {
    const root = document.body.appendChild(document.createElement('div'));
    const client = <>{<p>one</p>}</>;

    root.innerHTML = '<!--fragment--><!--fragment--><p>one</p>';
    const unmount = hydrate(client, root);
    expect(root.innerHTML).toBe(rendered(client));
    unmount();

    root.innerHTML = '<!--fragment--><!--fragment--><p>one</p><!--/component--><!--/fragment-->';
    hydrate(client, root);
    expect(root.innerHTML).toBe(rendered(client));
  });
});
