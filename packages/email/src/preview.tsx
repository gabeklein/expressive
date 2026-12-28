import { style, type JSX } from '@expressive/dom';
import { Component, Context, ref, set } from '@expressive/mvc';

import { render } from './render';

interface Hot {
  on(event: string, callback: () => void): void;
  off(event: string, callback: () => void): void;
}

/**
 * Show an email in a page, as `render` writes it.
 *
 * Children are rendered as an email, in an `<iframe>` that runs no scripts. They need a whole document, as `render` does.
 * Context above is available to them. Renders again when children change and after a hot update, keeping its scroll position.
 * `fallback` shows until the first render is done. What `render` rejects goes to `catch`, or the nearest above.
 * `style` applies to the frame, which is the width of its container and the height of the window.
 */
export class Preview extends Component {
  children?: Component.Node = undefined;

  protected frame = ref<HTMLIFrameElement>();
  protected top = 0;
  protected html = set<string>();
  protected error?: unknown = undefined;

  protected new() {
    const { hot } = import.meta as { hot?: Hot };
    let latest: object | undefined;

    const draw = async () => {
      const current = (latest = {});
      let html = '';
      let error: unknown;

      this.error = undefined;
      // Started inside another render, it would share that pass and not wait for what suspends.
      await undefined;

      try {
        ({ html } = await render(
          <Component for={Context.get(this)}>{this.children}</Component>
        ));
      } catch (thrown) {
        error = thrown;
      }

      if (latest === current) {
        this.top = this.frame.current?.contentWindow?.scrollY ?? this.top;
        this.error = error;
        this.html = html;
      }
    };

    draw();
    this.set('children', () => void draw());
    hot?.on('vite:afterUpdate', draw);

    return () => {
      latest = undefined;
      hot?.off('vite:afterUpdate', draw);
    };
  }

  render(props: Pick<JSX.IntrinsicElements['iframe'], 'style'>) {
    const { error } = this;

    if (error) throw error;

    return (
      <iframe
        _frame
        onLoad={({ currentTarget }) =>
          currentTarget.contentWindow!.scrollTo(0, this.top)
        }
        ref={this.frame}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcdoc={this.html}
        style={props.style}
        title="Email preview"
      />
    );
  }
}

style(Preview, {
  _frame: { display: 'block', width: '100%', height: '100vh', border: 0 }
});
