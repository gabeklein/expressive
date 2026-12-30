import { Component, pending } from '@expressive/mvc';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { flushMicrotasks, lazy, mount, until } from '../test.setup';
import { Portal, hydrate, render } from './index';
import { renderToString } from './server';

const about = (content: string) => <meta name="description" content={content} />;
const list = (selector = 'meta') => [...document.head.querySelectorAll(selector)].map((each) => each.getAttribute('content'));

class Toggles extends Component {
  layout = true;
  page = true;
}

describe('head', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.head.innerHTML = '';
  });

  const Page = () => <article><title>Page</title>{about('page')}<link rel="canonical" href="/page" /></article>;
  const Early = () => <><title>Layout</title>{about('layout')}<link rel="canonical" href="/" /></>;

  class Site extends Toggles {
    render() {
      return <main>{this.layout && <Early />}<section>{this.page && <Page />}</section></main>;
    }
  }

  it('will show the innermost of each, whichever came last', async () => {
    class Layout extends Toggles {
      layout = false;

      render() {
        return <main>{this.layout && <><title>Layout</title>{about('layout')}</>}{this.page && <Page />}</main>;
      }
    }

    const [site, , release] = mount(Layout);

    site.layout = true;
    await flushMicrotasks();

    expect(document.title).toBe('Page');
    expect(document.head.querySelectorAll('title').length).toBe(1);
    expect(list()).toEqual(['page']);

    site.page = false;
    await flushMicrotasks();

    expect(document.title).toBe('Layout');
    expect(list()).toEqual(['layout']);

    release();
    expect(document.head.childNodes.length).toBe(0);
  });

  it('will put back what the document came with, where it was', async () => {
    const shell = '<title>Shell</title><meta name="Description" content="shell"><link rel="canonical" href="/shell"><meta charset="utf-8">';

    document.head.innerHTML = shell;

    const [site, , release] = mount(Site);

    expect(document.title).toBe('Page');
    expect(list('meta[name]')).toEqual(['page']);
    expect(document.head.querySelectorAll('link').length).toBe(1);
    expect(document.head.querySelector('meta[charset]')).not.toBeNull();

    site.page = false;
    await flushMicrotasks();
    expect(document.title).toBe('Layout');

    release();
    expect(document.head.innerHTML).toBe(shell);
  });

  it('will keep the several one component renders, with their details', () => {
    document.head.innerHTML = '<meta property="og:image" content="shell"><meta property="og:image:width" content="1">';

    const Cover = () => <><meta property="og:image" content="a" /><meta property="og:image:alt" content="A" /><meta property="og:image" content="b" /></>;
    const release = render(<div><meta property="og:image" content="layout" /><link rel="icon" href="/a" /><Cover /><link rel="icon" href="/b" /></div>, document.body);

    expect(list()).toEqual(['a', 'A', 'b']);
    expect(document.head.querySelectorAll('link').length).toBe(2);

    release();
    expect(list()).toEqual(['shell', '1']);
  });

  it('will treat other names in parts as their own', () => {
    const Post = () => <><meta property="al:ios:url" content="post" /><title>One</title><title>Two</title></>;
    const release = render(<div><meta property="al:ios:app_name" content="App" /><Post /></div>, document.body);

    expect(list()).toEqual(['App', 'post']);
    expect([...document.head.querySelectorAll('title')].map((each) => each.textContent)).toEqual(['Two']);
    release();
  });

  it('will show the last mounted of separate trees', () => {
    const first = render(<title>First</title>, document.createElement('div'));
    const second = render(<title>Second</title>, document.createElement('div'));

    expect(document.title).toBe('Second');
    second();
    expect(document.title).toBe('First');
    first();
  });

  it('will leave out a page still held by a transition', async () => {
    const [Lazy, loaded] = lazy<{ default: () => Component.Node }>();

    class Tabs extends Component {
      next = false;
      fallback = <i>wait</i>;

      render() {
        return this.next ? <Next /> : <p>old</p>;
      }
    }

    const Next = () => <><title>Next</title>{about('next')}<Lazy /></>;
    const [tabs, root, release] = mount(Tabs);

    const moved = pending(() => (tabs.next = true));
    await until(() => expect(Lazy).toHaveBeenCalled());
    expect(root.textContent).toBe('old');
    expect(list()).toEqual([]);
    expect(document.title).toBe('');

    loaded.resolve({ default: () => <b>ready</b> });
    await moved;
    await until(() => expect(root.textContent).toBe('ready'));
    expect(list()).toEqual(['next']);
    expect(document.title).toBe('Next');

    release();
  });

  it('will follow an element that changes what it says', async () => {
    class Card extends Component {
      name = 'description';

      render() {
        return <div>{about('outer')}<Inner name={this.name} /></div>;
      }
    }

    const Inner = ({ name }: { name: string }) => <meta name={name} content="inner" />;
    const [card, , release] = mount(Card);

    expect(list()).toEqual(['inner']);

    card.name = 'author';
    await flushMicrotasks();
    expect(list('[name=description]')).toEqual(['outer']);
    expect(list('[name=author]')).toEqual(['inner']);

    release();
  });

  it('will fall back while a page is suspended', async () => {
    const [Lazy, loaded] = lazy<{ default: () => Component.Node }>();

    class Bound extends Toggles {
      page = false;
      fallback = <i>wait</i>;

      render() {
        return <><title>Page</title>{this.page && <Lazy />}</>;
      }
    }

    let bound!: Bound;
    const release = render(<div><title>Layout</title><Bound is={(self: Bound) => void (bound = self)} /></div>, document.body);

    expect(document.title).toBe('Page');

    bound.page = true;
    await flushMicrotasks();
    expect(document.title).toBe('Layout');

    loaded.resolve({ default: () => <b>ready</b> });
    await flushMicrotasks();
    expect(document.title).toBe('Page');

    release();
  });

  it('will show a tag which first appears while its page is suspended', async () => {
    const [Lazy, loaded] = lazy<{ default: () => Component.Node }>();

    class Page extends Toggles {
      named = false;
      fallback = <i>wait</i>;

      render() {
        return <>{this.named && <title>Page</title>}<Lazy /></>;
      }
    }

    let page!: Page;
    const release = render(<div><title>Layout</title><Page is={(self: Page) => void (page = self)} /></div>, document.body);

    page.named = true;
    await flushMicrotasks();
    expect(document.title).toBe('Layout');

    loaded.resolve({ default: () => <b>ready</b> });
    await flushMicrotasks();
    expect(document.title).toBe('Page');

    release();
  });

  it('will rank a portal where it was rendered', () => {
    const aside = document.body.appendChild(document.createElement('aside'));
    const root = document.body.appendChild(document.createElement('div'));
    const Dialog = () => <title>Dialog</title>;

    const release = render(
      <main>
        <Early />
        <Portal into={aside}><b /></Portal>
        <Portal into={aside}><Portal into={aside}><b /></Portal><Dialog />{about('dialog')}</Portal>
      </main>,
      root
    );

    expect(document.title).toBe('Dialog');
    expect(list()).toEqual(['layout']);

    release();
  });

  it('will rank components inside one portal by nesting', async () => {
    const Inner = () => about('inner');

    class Outer extends Toggles {
      page = false;

      render() {
        return <Portal into={document.body}><section>{this.page && <Inner />}</section>{about('outer')}</Portal>;
      }
    }

    class Shell extends Component {
      outer = new Outer();

      render() {
        return <Portal into={document.body}><Panel>{this.outer}</Panel></Portal>;
      }
    }

    const Panel = ({ children }: { children?: Component.Node }) => <>{about('panel')}{children}</>;
    const [shell, , release] = mount(Shell);

    expect(list()).toEqual(['outer']);

    shell.outer.page = true;
    await flushMicrotasks();
    expect(list()).toEqual(['inner']);

    release();
  });

  it('will keep a default a replaced element repeats', async () => {
    document.head.innerHTML = '<meta name="description" content="layout">';

    const { head, html } = await renderToString(<Site />);

    document.head.insertAdjacentHTML('afterbegin', head);
    document.body.innerHTML = html;
    hydrate(<Site />, document.body)();

    expect(list()).toEqual(['layout']);
  });

  it('will agree with the server, and hydrate over what it left', async () => {
    document.head.innerHTML = '<title>Shell</title>';

    const { head, html } = await renderToString(<Site />);

    expect(head).toBe('<title>Page</title><meta name="description" content="page"><link rel="canonical" href="/page">');

    document.head.insertAdjacentHTML('afterbegin', head);
    document.body.innerHTML = html;

    const release = hydrate(<Site />, document.body);

    expect(document.head.querySelectorAll('title, meta, link').length).toBe(3);
    expect(document.title).toBe('Page');

    release();
    expect(document.head.innerHTML).toBe('<title>Shell</title>');
  });
});
