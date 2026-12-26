import { Component, ref } from '@expressive/mvc';

import { Tabs } from '@expressive/mdx';
import { style } from './style';

/** An example running in a frame, over its source - which `playground.ts` fills in at build. */
export class Playground extends Component {
  of = '';
  files = '';
  height = 480;
  /** On a narrow screen, the example rather than its source. */
  page = true;
  frame = ref<HTMLIFrameElement>();

  protected new() {
    this.get(() => {
      const observer = new MutationObserver(this.paint);

      observer.observe(document.documentElement, {
        attributeFilter: ['style']
      });
      this.paint();
      return () => observer.disconnect();
    });
  }

  paint() {
    const page = this.frame.current?.contentDocument?.documentElement;

    const { colorScheme } = document.documentElement.style;

    if (page)
      colorScheme
        ? (page.dataset.theme = colorScheme)
        : delete page.dataset.theme;
  }

  show(page: boolean) {
    this.page = page;
  }

  render() {
    const { files, frame, height, of, page, paint, props, show } = this;

    return (
      <figure>
        <div style={{ height: `${height}px` }} _split>
          <div _source _off={page}>
            <Tabs labels={files.split(',')}>{props.children}</Tabs>
          </div>
          <iframe
            ref={frame}
            onLoad={paint}
            src={`/docs/live/dom.html?page=${of}`}
            title={`Example: ${of}`}
            loading="lazy"
            _off={!page}
          />
          <div _switch>
            <button
              type="button"
              aria-pressed={!page}
              onClick={() => show(false)}
              _on={!page}>
              Code
            </button>
            <button
              type="button"
              aria-pressed={page}
              onClick={() => show(true)}
              _on={page}>
              Preview
            </button>
          </div>
        </div>
        <a href={`/examples/${of}`}>Open in Playground →</a>
      </figure>
    );
  }
}

style(Playground, ($) => ({
  _figure: { margin: [24, 0] },
  _split: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    position: 'relative',
    overflow: 'hidden',
    edge: true,
    borderRadius: $.radius,
    $narrow: { gridTemplateColumns: '1fr' }
  },
  _source: {
    $gap: '0px',
    $line: 'transparent',
    $radius: '0px',
    '--mdx-tabs': '10px 10px 2px',
    minWidth: 0,
    overflow: 'auto',
    background: $.raised
  },
  _iframe: {
    display: 'block',
    width: '100%',
    height: '100%',
    border: 0,
    edge: 'InlineStart',
    $narrow: { border: 0 }
  },
  _off: { $narrow: { display: 'none' } },
  _switch: {
    display: 'none',
    $narrow: {
      display: 'flex',
      position: 'absolute',
      top: 8,
      right: 8,
      background: $.paper,
      edge: true,
      borderRadius: 8,
      overflow: 'hidden'
    }
  },
  _button: { bare: true, padding: [5, 10], fontSize: '0.75rem', color: $.soft },
  _on: { color: $.ink, background: $.fill },
  _a: {
    display: 'block',
    marginTop: 8,
    textAlign: 'end',
    fontSize: '0.875rem',
    color: $.soft,
    textDecoration: 'none',
    ':hover': { color: $.ink }
  }
}));
