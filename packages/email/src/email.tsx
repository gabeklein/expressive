import { style as rules } from '@expressive/dom';
import { Component, Context, get, ref, set } from '@expressive/mvc';

import { warn } from './check';
import { Envelope, type Options } from './document';
import { compose } from './render';

interface Hot {
  on(event: string, callback: () => void): void;
  // Vitest's has none.
  off?(event: string, callback: () => void): void;
}

/**
 * Marks its children as an email.
 *
 * In `render()`, it sets options of the document. Optional there, and safe to nest: an inner one overrides what it sets.
 *
 * In a page, it shows its children as `render()` writes them, in an `<iframe>` that runs no scripts.
 * It renders again when a prop changes and after a hot update. `fallback` shows until the first render is done;
 * what `render()` rejects goes to `catch`, or the nearest above.
 */
export class Email extends Component {
  children?: Component.Node = undefined;
  /** Shown beside the subject in an inbox, and hidden in the email. */
  preview?: string = undefined;
  /** Default `en`. */
  lang?: string = undefined;
  /** Default `ltr`. */
  dir?: Options['dir'] = undefined;
  /** Applies to the email's body. */
  style?: Options['style'] = undefined;

  protected outer?: Email = get(Email, false);
  protected envelope?: Envelope = get(Envelope, false);
  protected frame = ref<HTMLIFrameElement>();
  protected top = 0;
  protected html = set<string>();
  protected error?: unknown = undefined;

  protected new() {
    const hot = (import.meta as { hot?: Hot }).hot;
    let latest: object | undefined;

    if (this.envelope) return;

    const draw = async () => {
      const current = (latest = {});
      const { children, dir, lang, preview, style } = this;
      let html = '';
      let error: unknown;

      this.error = undefined;
      // Started inside another render, it would share that pass and not wait for what suspends.
      await undefined;

      try {
        const output = await compose(
          <Email dir={dir} lang={lang} preview={preview} style={style}>
            {children}
          </Email>,
          Context.get(this)
        );

        html = output.html;
        warn(output.warnings);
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

    for (const key of ['children', 'dir', 'lang', 'preview', 'style'] as const)
      this.set(key, () => void draw());

    hot?.on('vite:afterUpdate', draw);

    return () => {
      latest = undefined;
      hot?.off?.('vite:afterUpdate', draw);
    };
  }

  render() {
    const { children, dir, envelope, lang, preview, style } = this;

    if (envelope) {
      let depth = 0;

      for (let { outer } = this; outer; { outer } = outer) depth++;

      envelope._layers[depth] = { dir, lang, preview, style };

      return <>{children}</>;
    }

    if (this.error) throw this.error;

    return (
      <iframe
        _frame
        onLoad={({ currentTarget }) =>
          currentTarget.contentWindow!.scrollTo(0, this.top)
        }
        ref={this.frame}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcdoc={this.html}
        title="Email preview"
      />
    );
  }
}

rules(Email, {
  _frame: {
    display: 'block',
    width: '100%',
    height: '100vh',
    // Both apply only inside an element with a height, which the frame then fills.
    minHeight: '100%',
    maxHeight: '100%',
    border: 0
  }
});
