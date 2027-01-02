import { Component, ref } from '@expressive/mvc';

import { Scheme } from './scheme';
import { style } from './style';

/** An example, running in a document of its own that follows the page's color scheme. */
export class Frame extends Component {
  of = '';
  label = '';
  /** Without what its page says above it, and its title too if `all`. */
  quiet?: 'text' | 'all' = undefined;
  /** Told how tall the example is, which is then quiet. */
  fit?: (height: number) => void = undefined;
  ready = false;
  scheme = new Scheme();
  frame = ref<HTMLIFrameElement>();

  get src() {
    return `/frame/?page=${this.of}`;
  }

  protected new() {
    this.get(({ fit, quiet, ready }) => {
      if (ready && (quiet || fit))
        this.document.documentElement.dataset.quiet = quiet ?? 'text';
    });

    this.get(({ fit, ready }) => {
      if (!fit || !ready) return;

      const { body } = this.document;
      const root = body.querySelector<HTMLElement>('#root')!;
      const observer = new ResizeObserver(() => {
        const { paddingTop, paddingBottom } = getComputedStyle(body);

        if (root.offsetHeight)
          fit(
            root.offsetHeight + parseFloat(paddingTop) + parseFloat(paddingBottom)
          );
      });

      observer.observe(root);
      return () => observer.disconnect();
    });

    this.get(({ ready, scheme: { dark } }) => {
      if (ready)
        this.document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    });
  }

  get document() {
    return this.frame.current!.contentDocument!;
  }

  /** One sits at `/` while it runs, so reloading it lands on the site itself. */
  load() {
    this.ready = false;
    this.ready = this.document.body.classList.contains('example');

    if (!this.ready)
      this.frame.current!.contentWindow!.location.replace(this.src);
  }

  render() {
    const { frame, label, load, ready, src } = this;

    return (
      <iframe
        _ready={ready}
        ref={frame}
        title={`${label} example`}
        src={src}
        loading="lazy"
        onLoad={load}
      />
    );
  }
}

style(Frame, {
  display: 'block',
  width: '100%',
  height: '100%',
  border: 0,
  opacity: 0,
  transition: { opacity: 150 },
  _ready: { opacity: 1 },
  $still: { transition: 'none' }
});
