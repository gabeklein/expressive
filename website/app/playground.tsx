import { Link } from '@expressive/web';
import { Component } from '@expressive/mvc';
import { Tabs } from '@expressive/mdx';

import { Actions, Split } from './actions';
import { LABELS, plainly } from './examples';
import { Frame } from './frame';
import { Panes } from './panes';
import { style } from './style';

/** An example running in a frame, over its source - which `playground.ts` fills in at build. */
export class Playground extends Component {
  of = '';
  /** How much of its introduction is left to the page around it. */
  quiet: 'text' | 'all' = 'text';
  files = '';
  height = 480;
  /** What shows where there is room for one. */
  mode: 'code' | 'preview' = 'preview';
  stacked = false;
  runs = 0;

  render() {
    const { files, height, is, mode, of, props, quiet, runs, stacked } = this;

    return (
      <figure _whole={quiet == 'all'}>
        <div _panes style={{ height: `${height}px` }}>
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
          <Panes min={120} direction={stacked ? 'column' : 'row'}>
            <div _pane _off={mode != 'code'}>
              <div _source>
                <Tabs labels={files.split(',')}>{props.children}</Tabs>
              </div>
            </div>
            <div _pane _off={mode != 'preview'}>
              <Frame
                key={runs}
                quiet={quiet}
                of={of}
                label={plainly(LABELS[of])}
              />
              <Actions of={of} restart={() => is.runs++} />
              <Split stacked={stacked} toggle={() => (is.stacked = !stacked)} />
            </div>
          </Panes>
        </div>
        <Link _open to={`/examples/${of}`}>
          Open in Playground →
        </Link>
      </figure>
    );
  }
}

style(Playground, ($) => ({
  _figure: {
    margin: [24, 0],
    '--ui-accent': $.accent,
    '--ui-highlight': '#7864f799'
  },
  /** With no headings beside it, it has their room, over the empty column. */
  _whole: {
    $xl: { position: 'relative', zIndex: 1, marginInlineEnd: -252 }
  },
  _panes: { position: 'relative' },
  _pane: {
    flex: 1,
    position: 'relative',
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
    background: $.paper,
    edge: true,
    borderRadius: 8
  },
  _source: {
    $gap: '0px',
    $line: 'transparent',
    $radius: '0px',
    '--mdx-tabs': '10px 10px 2px',
    height: '100%',
    overflow: 'auto',
    background: $.raised
  },
  _off: { display: 'none', $sm: { display: 'block' } },
  _modes: {
    display: 'flex',
    gap: 2,
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 1,
    padding: 2,
    background: $.paper,
    edge: true,
    borderRadius: 6,
    $sm: { display: 'none' }
  },
  _mode: {
    padding: [4, 10],
    fontSize: '0.75rem',
    lineHeight: '16px',
    textTransform: 'capitalize',
    color: $.soft,
    borderRadius: 4
  },
  _picked: { color: $.ink, background: $.fill },
  _open: {
    display: 'block',
    marginTop: 8,
    textAlign: 'end',
    fontSize: '0.875rem',
    color: $.soft,
    ':hover': { color: $.ink }
  }
}));
