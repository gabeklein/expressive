import { Component, set } from '@expressive/mvc';
import { Layout } from '@expressive/ui';

import './Code.css';
import { Icon } from './Icon';
import { style } from './style';

const NARROW = '(max-width: 1000px)';

const SOURCES = import.meta.glob<Record<string, string>>(
  '../pages/**/App.tsx',
  { query: '?example', import: 'default' }
);

/** An example's source beside it running, or under it where there is no room. */
class Panes extends Layout {
  Root = Root;
  Handle = Handle;
  gap = 9;
  min = 120;
  hidden = false;

  protected new() {
    const narrow = matchMedia(NARROW);
    const fit = () => {
      this.direction = narrow.matches ? 'column' : 'row';
      this.hidden = narrow.matches;
      this.weights = [];
    };

    fit();

    this.get(() => {
      narrow.addEventListener('change', fit);
      return () => narrow.removeEventListener('change', fit);
    });
  }
}

function Root({ children }: { children: Component.Node }) {
  const { hidden, is, rootProps } = Panes.get();
  const { ref, style } = rootProps;

  return (
    <div ref={ref} style={hidden ? undefined : style}>
      {children}
      {hidden && (
        <button
          type="button"
          aria-label="Show code"
          onClick={() => (is.hidden = false)}>
          <Icon of="right" size={14} />
          Code
        </button>
      )}
    </div>
  );
}

style(Root, ($) => ({
  _div: {
    display: 'grid',
    gridTemplate: 'minmax(0, 1fr) / minmax(0, 1fr)',
    width: '100%',
    height: '100%',
    '--ui-highlight': $.accent,
    '--ui-accent': $.accent
  },
  _button: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--s1)',
    position: 'absolute',
    top: 'var(--s3)',
    left: 'var(--s3)',
    padding: 'var(--s1) var(--s3) var(--s1) var(--s2)',
    fontSize: 'var(--t-xs)',
    color: $.muted,
    background: $.surface,
    edge: true,
    ':hover': { color: $.fg, borderColor: $.accent }
  }
}));

function Handle(props: Layout.HandleProps) {
  const { hidden, row } = Panes.get();

  return (
    !hidden && (
      <div _row={row}>
        <Layout.Handle {...props} />
      </div>
    )
  );
}

style(Handle, ($) => ({
  _div: {
    display: 'grid',
    background: `linear-gradient(${$.line}, ${$.line}) center / 100% 1px no-repeat`
  },
  _row: { backgroundSize: '1px 100%' }
}));

class Source extends Component {
  path = '';
  file = 'App.tsx';
  fallback = null;

  /** Markup of each file by name. */
  files = set(this.load, true);

  protected new() {
    const { hot } = import.meta;
    const refresh = async () => (this.files = await this.load());

    this.get(() => {
      hot?.on('vite:afterUpdate', refresh);
      return () => hot?.off('vite:afterUpdate', refresh);
    });
  }

  load() {
    return SOURCES[`../pages/${this.path}/App.tsx`]();
  }

  render() {
    const { file, files, is } = this;
    const { hidden, is: panes } = Panes.get();

    return (
      <div _panel _away={hidden}>
        <div _bar>
          <div _files>
            {Object.keys(files).map((name) => (
              <button
                _file
                _active={name == file}
                key={name}
                type="button"
                aria-pressed={name == file}
                onClick={() => (is.file = name)}>
                {name}
              </button>
            ))}
          </div>
          <button
            _hide
            type="button"
            aria-label="Hide source"
            onClick={() => (panes.hidden = true)}>
            <Icon of="left" size={14} />
          </button>
        </div>
        <pre tabIndex={0} role="region" aria-label={`${file} source`}>
          <code data-source innerHTML={files[file]} />
        </pre>
      </div>
    );
  }
}

style(Source, ($) => ({
  _panel: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
    $narrow: { order: 1 }
  },
  _away: { display: 'none' },
  _bar: {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--s2)',
    padding: 'var(--s2) var(--s2) var(--s2) var(--s3)',
    edge: 'Bottom'
  },
  _files: {
    display: 'flex',
    flex: 1,
    gap: 'var(--s1)',
    overflowX: 'auto',
    scrollbarWidth: 'none'
  },
  _button: { color: $.muted, background: 'none', border: 0 },
  _file: {
    padding: 'var(--s1) var(--s3)',
    fontFamily: $.mono,
    fontSize: 'var(--t-xs)',
    whiteSpace: 'nowrap',
    borderRadius: 'var(--r-sm)',
    ':hover': { color: $.soft, background: $.hover }
  },
  _active: {
    color: $.accent,
    background: $.tint,
    ':hover': { color: $.accent, background: $.tint }
  },
  _hide: {
    display: 'flex',
    padding: 'var(--s1)',
    ':hover': { color: $.fg }
  },
  _pre: {
    flex: 1,
    minHeight: 0,
    margin: 0,
    padding: 'var(--s2) 0',
    overflow: 'auto',
    background: 'none',
    border: 0,
    borderRadius: 0
  },
  _code: { display: 'block', width: 'max-content', padding: '0 var(--s4) 0 0' }
}));

/** The running example, as `children`, with its source. */
export default function Code({
  path,
  children
}: {
  path: string;
  children: Component.Node;
}) {
  return (
    <Panes>
      <Source path={path} />
      <div>{children}</div>
    </Panes>
  );
}

style(Code, {
  _div: {
    position: 'relative',
    minWidth: 0,
    minHeight: 0,
    $narrow: { order: -1 }
  }
});
