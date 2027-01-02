import type { Component } from '@expressive/mvc';

import { Compare } from '../compare';
import { Section } from './section';
import { Snippet } from './snippet';
import { style } from './style';

/** The same thing written several ways, ours first. */
export function Comparison({
  kicker,
  title,
  ending,
  about,
  of,
  shaded,
  children
}: {
  kicker: string;
  title: string;
  /** Of the title, kept on one line. */
  ending: string;
  about: string;
  /** Sources by name. */
  of: Record<string, Snippet['of']>;
  shaded?: boolean;
  /** Below the sources. */
  children?: Component.Node;
}) {
  return (
    <Section id="comparison" shaded={shaded}>
      <div _head>
        <div _kicker>{kicker}</div>
        <h2>
          {title} <span _nowrap>{ending}</span>
        </h2>
        <p _lead>{about}</p>
      </div>
      <Compare _compare labels={Object.keys(of)}>
        {Object.entries(of).map(([label, source]) => (
          <Snippet key={label} of={source} counted />
        ))}
      </Compare>
      {children}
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
  _compare: { margin: 0 }
}));

/** A last word on them. */
export function Aside({ children }: { children?: Component.Node }) {
  return <p _lead>{children}</p>;
}

style(Aside, {
  _p: {
    maxWidth: 672,
    margin: [40, 'auto', 0],
    textAlign: 'center',
    textWrap: 'balance'
  }
});
