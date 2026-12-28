// @vitest-environment happy-dom
import { render as mount } from '@expressive/dom';
import { renderToString } from '@expressive/dom/server';
import { Component, get, pending, set } from '@expressive/mvc';
import { afterEach, describe, expect, it, vi } from 'vitest';

import '../test.setup';
import { Email } from './email';
import { Preview } from './preview';

let unmount: (() => void) | undefined;

afterEach(() => unmount?.());

function show(node: Component.Node) {
  const root = document.createElement('div');

  unmount = mount(node, root);

  return {
    root,
    frame: () => root.querySelector('iframe'),
    html: () => root.querySelector('iframe')?.getAttribute('srcdoc') || ''
  };
}

const Bad = () => <div style={{ position: 'absolute' }} />;

describe('Preview', () => {
  it('will show children as an email, in a frame without scripts', async () => {
    const { frame, html } = show(
      <Preview style={{ height: 300 }}>
        <Email>
          <div style={{ display: 'flex' }}>hello</div>
        </Email>
      </Preview>
    );

    await vi.waitFor(() => expect(html()).toMatch(/^<!DOCTYPE.*<table.*hello/));
    expect(frame()!.getAttribute('sandbox')).not.toContain('allow-scripts');
    expect(frame()!.style.height).toBe('300px');
  });

  it('will show its fallback until rendered', async () => {
    let ready!: (value: string) => void;

    class Late extends Component {
      value = set(() => new Promise<string>((done) => (ready = done)));

      render() {
        return <p>{this.value}</p>;
      }
    }

    const { root, frame, html } = show(
      <Preview fallback={<i>wait</i>}>
        <Email>
          <Late />
        </Email>
      </Preview>
    );

    await vi.waitFor(() => expect(ready).toBeDefined());
    expect(root.textContent).toBe('wait');
    expect(frame()).toBeNull();

    ready('late');
    await vi.waitFor(() => expect(html()).toContain('late'));
  });

  it('will pass a rejected style to the nearest catch', async () => {
    const caught = vi.fn();

    show(
      <Component catch={(error) => void caught(error.message)}>
        <Preview>
          <Email>
            <Bad />
          </Email>
        </Preview>
      </Component>
    );

    await vi.waitFor(() =>
      expect(caught).toHaveBeenCalledWith(
        'position on <div> has no equivalent in email.'
      )
    );
  });

  it('will render again when children change, and recover from an error', async () => {
    let page!: Page;

    class Page extends Component {
      body: Component.Node = 'one';

      new() {
        page = this;
      }

      render() {
        return (
          <Preview
            catch={(error, self) => {
              self.fallback = error.message;
            }}>
            <Email>{this.body}</Email>
          </Preview>
        );
      }
    }

    const { root, html } = show(<Page />);

    await vi.waitFor(() => expect(html()).toContain('one'));

    page.body = 'two';
    await vi.waitFor(() => expect(html()).toContain('two'));

    page.body = <Bad />;
    await vi.waitFor(() =>
      expect(root.textContent).toContain('no equivalent in email')
    );

    page.body = 'three';
    await vi.waitFor(() => expect(html()).toContain('three'));
    expect(root.textContent).not.toContain('no equivalent');
  });

  it('will keep the scroll position when rendered again', async () => {
    let page!: Page;

    class Page extends Component {
      body = 'one';

      new() {
        page = this;
      }

      render() {
        return (
          <Preview>
            <Email>{this.body}</Email>
          </Preview>
        );
      }
    }

    const { frame, html } = show(<Page />);

    await vi.waitFor(() => expect(html()).toContain('one'));

    const inner = { scrollY: 120, scrollTo: vi.fn() };

    Object.defineProperty(frame(), 'contentWindow', { value: inner });
    page.body = 'two';
    await vi.waitFor(() => expect(html()).toContain('two'));

    inner.scrollY = 0;
    frame()!.dispatchEvent(new Event('load'));
    expect(inner.scrollTo).toHaveBeenCalledWith(0, 120);
  });

  it('will keep the newest children when an older render ends last', async () => {
    let page!: Page;
    let ready!: (value: string) => void;

    class Late extends Component {
      value = set(() => new Promise<string>((done) => (ready = done)));

      render() {
        return <p>{this.value}</p>;
      }
    }

    class Page extends Component {
      body: Component.Node = 'one';

      new() {
        page = this;
      }

      render() {
        return (
          <Preview>
            <Email>{this.body}</Email>
          </Preview>
        );
      }
    }

    const { html } = show(<Page />);

    await vi.waitFor(() => expect(html()).toContain('one'));

    page.body = <Late />;
    await vi.waitFor(() => expect(ready).toBeDefined());

    page.body = 'three';
    await vi.waitFor(() => expect(html()).toContain('three'));

    ready('late');
    await new Promise((done) => setTimeout(done, 20));
    expect(html()).toContain('three');
  });

  it('will wait for children that suspend when shown by a transition', async () => {
    let page!: Page;
    const caught = vi.fn();

    class Late extends Component {
      value = set(() => new Promise<string>((done) => setTimeout(done, 10, 'late')));

      render() {
        return <p>{this.value}</p>;
      }
    }

    class Page extends Component {
      open = false;

      new() {
        page = this;
      }

      render() {
        return (
          this.open && (
            <Preview catch={(error) => void caught(error)}>
              <Email>
                <Late />
              </Email>
            </Preview>
          )
        );
      }
    }

    const { html } = show(<Page />);

    pending(() => {
      page.open = true;
    });

    await vi.waitFor(() => expect(html()).toContain('late'));
    expect(caught).not.toHaveBeenCalled();
  });

  it('will finish in a page rendered on the server', async () => {
    const { html } = await renderToString(
      <Preview>
        <Email>hello</Email>
      </Preview>
    );

    expect(html).toContain('hello');
    await expect(
      renderToString(
        <Preview>
          <Email>
            <Bad />
          </Email>
        </Preview>
      )
    ).rejects.toThrow('no equivalent in email');
  });

  it('will drop a render that ends after it is removed', async () => {
    let ready!: (value: string) => void;
    const error = vi.spyOn(console, 'error');

    class Late extends Component {
      value = set(() => new Promise<string>((done) => (ready = done)));

      render() {
        return <p>{this.value}</p>;
      }
    }

    show(
      <Preview>
        <Email>
          <Late />
        </Email>
      </Preview>
    );

    await vi.waitFor(() => expect(ready).toBeDefined());
    unmount!();
    unmount = undefined;
    ready('late');
    await new Promise((done) => setTimeout(done, 20));

    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('will give children the context above', async () => {
    class Theme extends Component {
      name = 'dark';
    }

    class Reads extends Component {
      theme = get(Theme);

      render() {
        return <p>{this.theme.name}</p>;
      }
    }

    const { html } = show(
      <Theme>
        <Preview>
          <Email>
            <Reads />
          </Email>
        </Preview>
      </Theme>
    );

    await vi.waitFor(() => expect(html()).toContain('dark'));
  });
});
