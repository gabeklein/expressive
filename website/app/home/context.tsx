import { Component } from '@expressive/mvc';

import { Icon } from '../icon';
import { Scheme } from '../scheme';
import { Open } from './open';
import { Section } from './section';
import { Snippet } from './snippet';
import source from './snippets/theme.tsx?snippet';
import { style } from './style';
import { Trace, type Step } from './trace';

export function Context() {
  return (
    <Section id="context">
      <div _head>
        <h2>Classes are their own context.</h2>
        <p _lead>
          Wrap a subtree in <code>{'<Component for={X}>'}</code> - components
          inside need only <code>X.get()</code> to interact with the nearest
          instance. Fully typed, zero boilerplate.
        </p>
      </div>
      <Demo />
      <p _lead _foot>
        No <code>{'createContext<T>'}</code>, null default, missing-provider
        guard to write and maintain. Every app needs this eventually. Jotai's
        Provider will wrap a whole atom store, MobX leaves it to you.
      </p>
    </Section>
  );
}

style(Context, {
  _head: {
    maxWidth: 672,
    margin: [0, 'auto', 48],
    textAlign: 'center'
  },
  _h2: { marginBottom: 16 },
  _foot: { maxWidth: 768, margin: [40, 'auto', 0], textAlign: 'center' }
});

const READ: Step[] = [
  [14, 'field'],
  [48, 'destructure'],
  [48, 'jsx']
];
const TOGGLE: Step[] = [[0, 'handler'], [70, 'assignment'], ...READ];

/** The page's own theme, beside a source that keeps up with it. */
class Demo extends Component {
  scheme = new Scheme();
  trace = new Trace();

  get mode() {
    return this.scheme.dark ? 'dark' : 'light';
  }

  protected new() {
    let shown: string | undefined;

    this.get(({ mode }) => {
      this.trace.write('mode', `'${mode}'`);

      if (shown) this.trace.play(this.pressed ? TOGGLE : READ);

      shown = mode;
      this.pressed = false;
    });
  }

  pressed = false;

  toggle() {
    this.pressed = true;
    this.scheme.toggle();
  }

  render() {
    const { mode, toggle, trace } = this;

    return (
      <div _demo ref={trace.root}>
        <div _source>
          <Snippet of={source} />
          <Open example="composition/context" />
        </div>
        <div _control>
          <button
            type="button"
            aria-label={`Switch to ${mode == 'light' ? 'dark' : 'light'} mode`}
            onClick={toggle}>
            <Icon of={mode == 'light' ? 'sun' : 'moon'} size={28} />
          </button>
          {mode} mode
        </div>
      </div>
    );
  }
}

style(Demo, ($) => ({
  _demo: {
    display: 'grid',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 28,
    $md: { gridTemplateColumns: 'minmax(0, max-content) 8rem', gap: 40 }
  },
  _source: { minWidth: 0 },
  _control: {
    display: 'grid',
    justifyItems: 'center',
    gap: 8,
    padding: 8,
    fontFamily: $.mono,
    fontSize: '0.875rem',
    color: $.soft
  },
  _button: {
    display: 'grid',
    placeItems: 'center',
    width: 64,
    height: 64,
    color: $.ink,
    background: $.paper,
    edge: true,
    borderRadius: 99,
    boxShadow: '0 1px 2px rgb(0 0 0 / 0.05)',
    ':hover': { background: $.fill }
  }
}));
