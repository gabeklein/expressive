import { Redirect, Route } from '@expressive/dev';
import { set } from '@expressive/mvc';

import { CodeLabel } from '../code-label';
import { LABELS, LANDING, MOVED, plainly } from '../examples';
import { Frame } from '../frame';
import { Icon } from '../icon';
import { Panes } from '../panes';
import { style } from '../style';
import Examples from './index';

const SOURCES = import.meta.glob<Record<string, string>>(
  '@examples/pages/**/App.tsx',
  { query: '?example', import: 'default' }
);

/** An example's source beside it running. */
export default class Example extends Route {
  static paths() {
    return Object.keys(LABELS).map((name) => `/examples/${name}`);
  }

  slug: string[] = [];
  file = 'App.tsx';
  /** What shows where there is room for one. */
  mode: 'code' | 'preview' = 'preview';
  stacked = false;
  runs = 0;

  /** Markup of each file by name. */
  files = set(() => {
    const name = this.slug.join('/');
    if (!LABELS[name])
      throw new Redirect(`/examples/${MOVED[name] ?? LANDING}`);

    return Object.entries(SOURCES).find(([path]) =>
      path.endsWith(`/pages/${name}/App.tsx`)
    )![1]();
  }, true);

  get name() {
    return this.slug.join('/');
  }

  async sandbox() {
    const { openSandbox } = await import('../sandbox');

    await openSandbox(this.name);
  }

  protected Index() {
    const { files, mode, name, runs, stacked } = this;
    const title = plainly(LABELS[name]);

    return (
      files && (
        <article>
          <title>{`${title} Example - Expressive MVC`}</title>
          <meta
            name="description"
            content={`${title} built with Expressive MVC - class-based reactive state for React, full source beside the running program.`}
          />
          <h1>{title}</h1>
          <Panes min={120} direction={stacked ? 'column' : 'row'}>
            <Source />
            <div _preview _away={mode == 'code'}>
              <Frame key={runs} of={name} label={title} />
              <Actions />
            </div>
          </Panes>
        </article>
      )
    );
  }
}

style(Example, ($) => ({
  _Index: {
    _article: {
      flex: 1,
      minWidth: 0,
      '--ui-accent': $.accent,
      '--ui-highlight': '#7864f799'
    },
    _h1: {
      position: 'absolute',
      width: 1,
      height: 1,
      overflow: 'hidden',
      clipPath: 'inset(50%)'
    },
    _preview: {
      flex: 1,
      position: 'relative',
      minWidth: 0,
      minHeight: 0,
      overflow: 'hidden',
      background: $.paper,
      edge: true,
      borderRadius: 8
    },
    _away: { display: 'none', $sm: { display: 'block' } }
  }
}));

function Source() {
  const { file, files, is, mode, name } = Example.get();
  const { docked, show } = Examples.get();

  return (
    <div _panel _reading={mode == 'code'}>
      <div _bar>
        <button
          _navigate
          _spare={docked}
          type="button"
          aria-label={`Open examples navigation for ${plainly(LABELS[name])}`}
          onClick={show}>
          <Icon of="show" />
          <CodeLabel>{LABELS[name]}</CodeLabel>
        </button>
        <div _files>
          {Object.keys(files).map((each) => (
            <button
              _file
              _active={each == file}
              key={each}
              type="button"
              aria-pressed={each == file}
              onClick={() => (is.file = each)}>
              {each}
            </button>
          ))}
        </div>
        <div _modes role="group" aria-label="Panel">
          {(['code', 'preview'] as const).map((each) => (
            <button
              _mode
              _picked={each == mode}
              key={each}
              type="button"
              aria-pressed={each == mode}
              onClick={() => (is.mode = each)}>
              {each}
            </button>
          ))}
        </div>
      </div>
      <div _view>
        {Object.entries(files).map(([each, html]) => (
          <pre
            key={each}
            hidden={each != file}
            tabIndex={0}
            role="region"
            aria-label={`${each} source`}>
            <code data-numbered innerHTML={html} />
          </pre>
        ))}
      </div>
    </div>
  );
}

style(Source, ($) => ({
  _panel: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
    background: $.paper,
    edge: true,
    borderRadius: 8,
    _files: { visibility: 'hidden', $sm: { visibility: 'visible' } },
    _view: { display: 'none', $sm: { display: 'block' } }
  },
  _reading: {
    flex: 1,
    _files: { visibility: 'visible' },
    _view: { display: 'block' }
  },
  _bar: {
    display: 'flex',
    alignItems: 'center',
    flex: 'none',
    height: 40,
    paddingRight: 4,
    edge: 'Bottom'
  },
  _navigate: {
    row: 6,
    flex: 'none',
    maxWidth: 224,
    padding: [0, 8, 0, 12],
    fontSize: '0.875rem',
    fontWeight: 500,
    whiteSpace: 'nowrap',
    color: $.soft,
    ':hover': { color: $.ink },
    _span: { overflow: 'hidden', textOverflow: 'ellipsis' }
  },
  _spare: { $xl: { display: 'none' } },
  _files: {
    display: 'flex',
    flex: 1,
    alignSelf: 'stretch',
    minWidth: 0,
    padding: [0, 8],
    overflowX: 'auto',
    scrollbarWidth: 'none'
  },
  _file: {
    flex: 'none',
    padding: [0, 12],
    fontSize: '0.875rem',
    color: $.soft,
    ':hover': { color: $.ink }
  },
  _active: { fontWeight: 600, color: $.accent, ':hover': { color: $.accent } },
  _modes: { display: 'flex', gap: 2, $sm: { display: 'none' } },
  _mode: {
    padding: [4, 10],
    fontSize: '0.75rem',
    lineHeight: '16px',
    textTransform: 'capitalize',
    color: $.soft,
    borderRadius: 4
  },
  _picked: { color: $.ink, background: $.fill },
  _view: { flex: 1, minHeight: 0 },
  _pre: { height: '100%', margin: 0, padding: [14, 0], overflow: 'auto' },
  _code: {
    display: 'block',
    width: 'max-content',
    padding: [0, 16],
    fontFamily: $.mono,
    fontSize: '13px',
    lineHeight: '24px',
    background: 'none'
  }
}));

function Actions() {
  const { is, sandbox, stacked } = Example.get();
  const split = `Split panels ${stacked ? 'vertically' : 'horizontally'}`;

  return (
    <>
      <div _actions>
        <button
          _action
          type="button"
          aria-label="Restart example"
          title="Restart example"
          onClick={() => is.runs++}>
          <Icon of="restart" />
        </button>
        <button
          _action
          type="button"
          aria-label="Open in CodeSandbox"
          title="Open in CodeSandbox"
          onClick={sandbox}>
          <Icon of="external" />
        </button>
      </div>
      <button
        _action
        _split
        type="button"
        aria-label={split}
        title={split}
        onClick={() => (is.stacked = !stacked)}>
        <Icon of={stacked ? 'columns' : 'rows'} />
      </button>
    </>
  );
}

style(Actions, ($) => ({
  _actions: {
    display: 'flex',
    gap: 4,
    position: 'absolute',
    right: 8,
    bottom: 8
  },
  _action: {
    display: 'grid',
    placeItems: 'center',
    width: 32,
    height: 32,
    color: $.soft,
    background: $.paper,
    edge: true,
    borderRadius: 6,
    boxShadow: '0 1px 2px rgb(0 0 0 / 0.05)',
    ':hover': { color: $.ink }
  },
  _split: {
    display: 'none',
    position: 'absolute',
    top: 8,
    right: 8,
    width: 42,
    height: 42,
    $sm: { display: 'grid' }
  }
}));
