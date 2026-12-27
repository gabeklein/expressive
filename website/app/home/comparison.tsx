import { Compare } from '../compare';
import { Open } from './open';
import { Section } from './section';
import { Snippet } from './snippet';
import expressive from './snippets/compare/expressive.tsx?snippet';
import hooks from './snippets/compare/hooks.tsx?snippet';
import jotai from './snippets/compare/jotai.tsx?snippet';
import mobx from './snippets/compare/mobx.tsx?snippet';
import redux from './snippets/compare/redux.tsx?snippet';
import xstate from './snippets/compare/xstate.tsx?snippet';
import zustand from './snippets/compare/zustand.tsx?snippet';
import { style } from './style';

const SOURCES = {
  FooBarBaz: expressive,
  Hooks: hooks,
  Zustand: zustand,
  Jotai: jotai,
  Redux: redux,
  XState: xstate,
  MobX: mobx
};

export function Comparison() {
  return (
    <Section id="comparison">
      <div _head>
        <div _kicker>For local state</div>
        <h2>
          The same logic. <span _nowrap>Half the noise.</span>
        </h2>
        <p _lead>
          Say you want a widget that owns a few values and re-renders when they
          change. Every example has the same state and behavior - in Expressive,
          the widget is the class.
        </p>
      </div>
      <Compare _compare labels={Object.keys(SOURCES)}>
        {Object.entries(SOURCES).map(([label, source]) => (
          <Snippet key={label} of={source} counted />
        ))}
      </Compare>
      <Open example="essentials/counter" />
      <p _lead _foot>
        With MVC, destructuring <em>is</em> your dependency list. Just read a
        field to subscribe to it. No setters, dependency arrays, or memoized
        callbacks.
      </p>
    </Section>
  );
}

style(Comparison, ($) => ({
  _head: { maxWidth: 768, marginBottom: 48 },
  _kicker: {
    marginBottom: 12,
    fontSize: '0.75rem',
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    color: $.soft
  },
  _h2: { marginBottom: 16 },
  _compare: { margin: 0 },
  _foot: { maxWidth: 672, margin: [40, 'auto', 0], textAlign: 'center' }
}));
