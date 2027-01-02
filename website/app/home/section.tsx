import type { Component } from '@expressive/mvc';

import { Reveal } from './reveal';
import { fade } from '../style';
import { style } from './style';

export function Section({
  id,
  shaded,
  children
}: {
  id?: string;
  /** Set apart from its neighbors. */
  shaded?: boolean;
  children?: Component.Node;
}) {
  return (
    <section _shaded={shaded} data-plain={!shaded || undefined} id={id}>
      <div _inner>{children}</div>
    </section>
  );
}

style(Section, ($) => ({
  padding: [0, 24],
  $lg: { padding: [0, 50] },
  $xl: { paddingInlineStart: 'calc(50px + var(--side, 0px))' },
  _shaded: { background: fade($.ink, 2) },
  _inner: {
    maxWidth: 1080,
    margin: [0, 'auto'],
    padding: [64, 0],
    $md: { padding: [96, 0] }
  }
}));

/** Points made two abreast, each under a rule. */
export function Points({ children }: { children?: Component.Node }) {
  return <div>{children}</div>;
}

style(Points, {
  display: 'grid',
  gap: [32, 40],
  $md: { gridTemplateColumns: '1fr 1fr' }
});

export function Point({
  title,
  delay,
  children
}: {
  title: string;
  delay?: number;
  children?: Component.Node;
}) {
  return (
    <Reveal _point delay={delay}>
      <h3>{title}</h3>
      <p>{children}</p>
    </Reveal>
  );
}

style(Point, ($) => ({
  _point: {
    '::before': {
      content: "''",
      display: 'block',
      height: 3,
      marginBottom: 16,
      background: fade($.ink, 10),
      borderRadius: 99
    }
  },
  _h3: { fontSize: '1rem', fontWeight: 600, marginBottom: 8 },
  _p: { lineHeight: 1.625, color: $.soft, textWrap: 'pretty' }
}));
