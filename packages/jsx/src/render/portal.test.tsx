import { describe, expect, it, vi } from 'vitest';

import { Component, pending } from '@expressive/mvc';

import { Portal } from '../node/vnode';
import { flushMicrotasks, html, lazy, mount, until } from '../../test.setup';

describe('Portal', () => {
  it('will render and move portal children with logical context', async () => {
    const aside = document.createElement('aside');
    const nextPortal = document.createElement('aside');

    class Modal extends Component {
      message = 'open';
      target = aside;

      render() {
        return <Portal into={this.target}><button>{this.message}</button></Portal>;
      }
    }

    const [modal, root, release] = mount(Modal);

    expect(root.querySelector('button')).toBeNull();
    expect(aside.textContent).toBe('open');

    modal.message = 'closed';
    await flushMicrotasks();
    expect(aside.textContent).toBe('closed');

    modal.target = nextPortal;
    await flushMicrotasks();
    expect(aside.textContent).toBe('');
    expect(nextPortal.textContent).toBe('closed');

    release();
    expect(nextPortal.textContent).toBe('');
  });

  it('will keep a portal which mounts behind a fallback off the page until revealed, in order', async () => {
    const aside = document.createElement('aside');
    const [Lazy, loaded] = lazy();

    class Page extends Component {
      step = 0;
      fallback = <i>wait</i>;

      render() {
        const { step } = this;

        return (
          <>
            <Portal into={aside}><b>1</b></Portal>
            {step > 1 && <Portal into={aside}><b>2</b></Portal>}
            <Portal into={aside}><b>3</b></Portal>
            {step > 0 && <Lazy />}
          </>
        );
      }
    }

    const [page, , release] = mount(Page);

    page.step = 1;
    await flushMicrotasks();
    page.step = 2;
    await flushMicrotasks();
    expect(html(aside)).toBe('');

    loaded.resolve(() => null);
    await flushMicrotasks();
    expect(html(aside)).toBe('<b>1</b><b>2</b><b>3</b>');

    release();
    expect(aside.childNodes).toHaveLength(0);
  });

  it.each(['outer', 'inner'])('will show portals of nested boundaries as each is revealed, the %s first', async (first) => {
    const aside = document.createElement('aside');
    const [Outer, outer] = lazy();
    const [Inner, inner] = lazy();
    const loaded = () => null;

    class Page extends Component {
      fallback = <i>wait</i>;
      late = false;

      render() {
        return (
          <>
            <Portal into={aside}>outer </Portal>
            <Component fallback={<Portal into={aside}>loading </Portal>}>
              <Portal into={aside}>inner </Portal>
              <Inner />
            </Component>
            {this.late && <Outer />}
          </>
        );
      }
    }

    const [page, , release] = mount(Page);

    await flushMicrotasks();
    expect(aside.textContent).toBe('outer loading ');

    page.late = true;
    await flushMicrotasks();
    expect(aside.textContent).toBe('');

    (first == 'outer' ? outer : inner).resolve(loaded);
    await flushMicrotasks();
    expect(aside.textContent).toBe(first == 'outer' ? 'outer loading ' : '');

    (first == 'outer' ? inner : outer).resolve(loaded);
    await flushMicrotasks();
    expect(aside.textContent).toBe('outer inner ');

    release();
    expect(aside.childNodes).toHaveLength(0);
  });

  it.each(['bare', 'wrapped'])('will keep portals of %s content a transition holds off the page until it shows, in order', async (kind) => {
    const aside = document.createElement('aside');
    const [Lazy, loaded] = lazy();
    const [Later, later] = lazy();
    const effect = vi.fn();

    class Tab extends Component {
      protected new() {
        this.get(() => void effect(aside.textContent));
      }

      render() {
        return <b>1</b>;
      }
    }

    class App extends Component {
      page = 'old';

      render() {
        if (this.page == 'old') return [<Portal into={aside}>old</Portal>];

        const page = [
          <p><Portal into={aside}><Tab /></Portal></p>,
          <Lazy />,
          <Later />,
          <Portal into={aside}>4</Portal>
        ];

        return kind == 'bare' ? page : <main>{page}</main>;
      }
    }

    const [app, root, release] = mount(App);

    pending(() => (app.page = 'new'));
    await until(() => expect(Lazy).toHaveBeenCalled());
    expect(aside.textContent).toBe('old');

    loaded.resolve(() => <Portal into={aside}>2</Portal>);
    await until(() => expect(Later).toHaveBeenCalled());
    expect(aside.textContent).toBe('old');
    expect(effect).not.toHaveBeenCalled();

    later.resolve(() => <Portal into={aside}>3</Portal>);
    await until(() => expect(aside.textContent).toBe('1234'));
    expect(root.textContent).toBe('');
    expect(effect).toHaveBeenCalledExactlyOnceWith('1234');

    release();
    expect(aside.childNodes).toHaveLength(0);
  });

  it('will drop portals of content a transition leaves before it shows', async () => {
    const aside = document.createElement('aside');
    const [Lazy] = lazy();

    class App extends Component {
      page = 1;

      render() {
        return this.page == 2 ? <main><Portal into={aside}>held</Portal><Lazy /></main> : <p>page {this.page}</p>;
      }
    }

    const [app, root] = mount(App);

    pending(() => (app.page = 2));
    await until(() => expect(Lazy).toHaveBeenCalled());
    pending(() => (app.page = 3));
    await until(() => expect(root.textContent).toBe('page 3'));
    expect(aside.childNodes).toHaveLength(0);
  });
});
