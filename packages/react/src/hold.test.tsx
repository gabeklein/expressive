import { Component } from '@expressive/mvc';
import { Redirect, Route, Router } from '@expressive/url';
import { act, render } from '@testing-library/react';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { mockError, mockPromise, preactDiffers, react19 } from '../test.setup';
import '.';

const never = () => new Promise<void>(() => {});
const settle = () => act(async () => void await new Promise((done) => setTimeout(done, 10)));

const Bad = ({ why = 'boom' }) => {
  throw new Error(why);
};

describe('held catch', () => {
  mockError();

  function setup(initial: ReactNode, onCatch: () => Promise<void> | void = never) {
    const caught = vi.fn();

    class Holds extends Component {
      fallback: ReactNode = 'loading';

      catch(error: Error) {
        caught(error.message);
        this.fallback = `failed: ${error.message}`;
        return onCatch();
      }
    }

    const view = render(<Holds>{initial}</Holds>);

    return {
      caught,
      Holds,
      view,
      text: () => view.container.textContent,
      async show(children: ReactNode, props?: {}) {
        view.rerender(<Holds {...props}>{children}</Holds>);
        await settle();
      }
    };
  }

  it('will show new children', async () => {
    const { show, text } = setup(<Bad />);
    await settle();
    expect(text()).toBe('failed: boom');

    await show('good');
    expect(text()).toBe('good');
  });

  it('will show a default fallback while new children load', async () => {
    const loads = mockPromise();
    let loaded = false;
    const Loads = () => {
      if (!loaded) throw loads;
      return 'loaded';
    };

    const { show, text } = setup(<Bad />);
    await settle();
    await show(<Loads />);
    expect(text()).toBe('loading');

    loaded = true;
    await act(async () => loads.resolve());
    await settle();
    expect(text()).toBe('loaded');
  });

  it('will render again when a field its render read changes', async () => {
    let panel!: Panel;

    class Panel extends Component {
      id = 'bad';

      catch() {
        this.fallback = 'failed';
        return never();
      }

      render() {
        return this.id == 'bad' ? <Bad /> : this.id;
      }
    }

    const { container } = render(<Panel is={(x) => void (panel = x)} />);
    await settle();
    expect(container.textContent).toBe('failed');

    await act(async () => void (panel.id = 'good'));
    await settle();
    expect(container.textContent).toBe('good');
  });

  it('will not call catch again for the same error', async () => {
    const { caught, show, text } = setup(<Bad />);
    await settle();

    await show(<Bad />);
    await show(<Bad />, { fallback: <i>waiting</i> });

    expect(text()).toBe('failed: boom');
    expect(caught).toHaveBeenCalledTimes(1);

    await show('good');
    expect(text()).toBe('good');
  });

  it('will not loop where catch updates what renders it', async () => {
    const caught = vi.fn();

    class Parent extends Component {
      count = 0;

      render() {
        return (
          <Component catch={() => {
            caught();
            this.count++;
            return never();
          }} fallback="failed">
            {this.count}<Bad />
          </Component>
        );
      }
    }

    const { container } = render(<Parent />);
    await settle();

    expect(container.textContent).toBe('failed');
    expect(caught).toHaveBeenCalledTimes(1);
  });

  it('will keep what catch showed while new children fail too', async () => {
    const { caught, show, text } = setup(<Bad />);
    await settle();
    await show(<Bad why="worse" />);

    expect(text()).toBe('failed: boom');
    expect(caught.mock.calls).toEqual([['boom']]);

    await show('good');
    await show(<Bad why="worse" />);

    expect(text()).toBe('failed: worse');
    expect(caught.mock.calls).toEqual([['boom'], ['worse']]);
  });

  it('will not render failed content again for equal props', async () => {
    const content = vi.fn();
    const Fails = () => {
      content();
      throw new Error('boom');
    };
    const children = <Fails />;
    const { show, text } = setup(children);
    await settle();
    content.mockClear();

    await show(children);

    expect(content).not.toHaveBeenCalled();
    expect(text()).toBe('failed: boom');
  });

  it.each(['resolves', 'rejects'])('will ignore a replaced catch which %s', async (how) => {
    const gate = mockPromise();
    const { show, text } = setup(<Bad />, () => gate);
    await settle();
    await show('good');

    await act(async () => how == 'resolves' ? gate.resolve() : gate.reject(new Error('late')));
    await settle();

    expect(text()).toBe('good');
  });

  it('will ignore a replaced catch while new children show an error of their own', async () => {
    const gate = mockPromise();
    const { caught, show, text } = setup(<Bad />, () => gate);
    await settle();
    await show(<Component fallback="inner" catch={never}><Bad /></Component>);
    expect(text()).toBe('inner');

    await act(async () => gate.reject(new Error('late')));
    await settle();

    expect(text()).toBe('inner');
    expect(caught).toHaveBeenCalledTimes(1);
  });

  describe('which updates what it renders', () => {
    let count = 0;

    const Varies = () => {
      throw new Error(`request ${++count} failed`);
    };

    const Throw = ({ value }: { value: unknown }) => {
      throw value;
    };

    const Loads = () => {
      const [load] = useState(() => cache ||= new Promise((_, fail) => setTimeout(() => fail(new Error('offline')))));
      const [error, setError] = useState<Error>();

      useEffect(() => {
        cache = undefined;
        load.catch(setError);
      }, [load]);

      if (error) throw error;
      return 'loading';
    };

    let cache: Promise<never> | undefined;

    class Inner extends Component {
      async catch(error: Error) {
        throw error;
      }
    }

    class Throws extends Component {
      catch(error: Error) {
        throw error;
      }
    }

    const cases: [string, ReactNode][] = [
      ['a varying message', <Varies />],
      ['an inner catch rejecting', <Inner><Bad /></Inner>],
      ['two inner catches rejecting', <Inner><Inner><Bad /></Inner></Inner>],
      ['an inner catch rejecting a string', <Inner><Throw value="boom" /></Inner>],
      ['content failing after it loads', <Loads />]
    ];

    it.each(cases)('will not loop with %s', (_, content) => stops(content));

    it('will not loop where a catch prop updates its parent', async () => {
      const caught = vi.fn();

      const Parent = () => {
        const [failures, setFailures] = useState(0);

        return (
          <Component fallback="failed" catch={() => {
            caught();
            if (failures < 20) setFailures(failures + 1);
            return never();
          }}>
            {failures}<Loads />
          </Component>
        );
      };

      const { container } = render(<Parent />);
      for (let i = 0; i < 5; i++) await settle();

      expect(container.textContent).toBe('failed');
      expect(caught).toHaveBeenCalledTimes(1);
    });

    react19.it('will not loop with an inner catch throwing', () => stops(<Throws><Bad /></Throws>));

    async function stops(content: ReactNode) {
      const caught = vi.fn();

      class Outer extends Component {
        failures = 0;
        fallback: ReactNode = 'failed';

        catch() {
          caught();
          if (this.failures < 20) this.failures++;
          return never();
        }

        render() {
          return [this.failures, <i key="content">{content}</i>];
        }
      }

      const { container } = render(<Outer />);
      for (let i = 0; i < 5; i++) await settle();

      expect(container.textContent).toBe('failed');
      expect(caught).toHaveBeenCalledTimes(1);
    }
  });

  it('will call catch for an error beside new children showing their own', async () => {
    const inner = <Component fallback="inner" catch={never}><Bad /></Component>;
    let fail!: () => void;

    class Later extends Component {
      failed = false;

      new() {
        fail = () => void (this.failed = true);
      }

      render() {
        return this.failed ? <Bad why="worse" /> : 'fine ';
      }
    }

    const { caught, show, text } = setup(<Bad />);
    await settle();
    await show([<Later key="later" />, <b key="inner">{inner}</b>]);
    expect(text()).toBe('fine inner');

    await act(async () => fail());
    await settle();

    expect(text()).toBe('failed: worse');
    expect(caught.mock.calls).toEqual([['boom'], ['worse']]);
  });

  it('will call catch again once an inner catch recovered', async () => {
    const gate = mockPromise();
    let fixed = false;

    class Inner extends Component {
      catch() {
        return gate;
      }
    }

    const Child = () => fixed ? 'good' : <Bad />;
    const { caught, show, text } = setup(<Bad />);
    await settle();
    await show(<Inner><Child /></Inner>);
    expect(text()).toBe('');

    fixed = true;
    await act(async () => gate.resolve());
    await settle();
    expect(text()).toBe('good');

    await show(<Bad why="worse" />);
    expect(text()).toBe('failed: worse');
    expect(caught).toHaveBeenCalledTimes(2);
  });

  it('will recover once a catch kept for the same error resolves', async () => {
    const gate = mockPromise();
    let fixed = false;
    const Child = () => fixed ? 'good' : <Bad />;
    const { show, text } = setup(<Child />, () => gate);
    await settle();
    await show(<Child />);

    fixed = true;
    await act(async () => gate.resolve());
    await settle();

    expect(text()).toBe('good');
  });

  describe('in a route', () => {
    async function mount() {
      const caught = vi.fn();
      const router = Router.new();

      class Section extends Route {
        catch(error: Error) {
          if (error instanceof Redirect) return super.catch(error);
          caught(router.path);
          this.fallback = `failed: ${router.path}`;
          return never();
        }
      }

      const Leaves = () => {
        throw new Redirect('/other');
      };

      router.path = '/x/bad';

      const { container } = render(
        <Suspense>
          <Component for={router}>
            <Route>
              <Section to="x">
                <Route to="bad" as={Bad} />
                <Route to="worse" as={Bad} />
                <Route to="leaves" as={Leaves} />
                <Route to="ok" as={() => 'ok'} />
              </Section>
              <Route to="other" as={() => 'other'} />
            </Route>
          </Component>
        </Suspense>
      );

      await settle();
      expect(container.textContent).toBe('failed: /x/bad');

      return {
        caught,
        async go(path: string) {
          await act(async () => router.go(path));
          await settle();
          return container.textContent;
        }
      };
    }

    it.each([
      ['a sibling page', '/x/ok', 'ok'],
      ['a page outside', '/other', 'other'],
      ['where a sibling redirects', '/x/leaves', 'other']
    ])('will show %s', async (_, path, text) => {
      const { go } = await mount();
      expect(await go(path)).toBe(text);
      expect(await go('/x/ok')).toBe('ok');
      expect(await go('/other')).toBe('other');
      expect(await go('/x/bad')).toBe('failed: /x/bad');
    });

    it('will show the page catch navigates to', async () => {
      const router = Router.new();

      class Section extends Route {
        catch() {
          this.fallback = 'failed';
          router.go('/x/ok');
          return never();
        }
      }

      router.path = '/x/bad';

      const { container } = render(
        <Component for={router}>
          <Route>
            <Section to="x">
              <Route to="bad" as={Bad} />
              <Route to="ok" as={() => 'ok'} />
            </Section>
          </Route>
        </Component>
      );

      await settle();
      await settle();
      expect(container.textContent).toBe('ok');
    });

    preactDiffers('will show an error in a wrapped section which rendered again', async () => {
      const router = Router.new();
      let section!: Section;

      class Section extends Route {
        note = 0;
        fallback = 'failed';

        catch() {
          return never();
        }

        render() {
          return <div>{this.note}{super.render()}</div>;
        }
      }

      router.path = '/x/ok';

      const { container } = render(
        <Component for={router}>
          <Route>
            <Section to="x" is={(x) => void (section = x)}>
              <Route to="bad" as={Bad} />
              <Route to="ok" as={() => 'ok'} />
            </Section>
          </Route>
        </Component>
      );

      await settle();
      await act(async () => void section.note++);
      await settle();
      await act(async () => router.go('/x/bad'));
      await settle();

      expect(container.textContent).toBe('failed');
    });

    it('will call catch for the same error at another page', async () => {
      const { caught, go } = await mount();

      expect(await go('/x/worse')).toBe('failed: /x/worse');
      expect(caught.mock.calls).toEqual([['/x/bad'], ['/x/worse']]);
      expect(await go('/x/ok')).toBe('ok');
    });
  });
});
