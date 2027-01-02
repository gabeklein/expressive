import type { Component } from '@expressive/mvc';

import { Copy } from './copy';
import { Start } from './hero';
import { Section } from './section';
import { style } from './style';

export function Begin({
  title,
  about,
  install,
  label = 'Add to your app',
  start,
  docs,
  ask,
  children
}: {
  title: string;
  about: string;
  install: string;
  /** What installing it does. */
  label?: string;
  start?: string;
  docs?: string;
  /** What to put to an agent. */
  ask: string;
  /** In small print. */
  children?: Component.Node;
}) {
  return (
    <Section id="cta">
      <div _center>
        <h2>{title}</h2>
        <p _lead>{about}</p>
        <div _links>
          <Start last start={start} docs={docs} />
        </div>
        <div _commands>
          <Copy label={label} command={install} />
          <Copy label={ask} command="npx skills add gabeklein/expressive" />
        </div>
        <p _note>{children}</p>
      </div>
    </Section>
  );
}

style(Begin, ($) => ({
  _center: {
    maxWidth: 672,
    margin: [0, 'auto'],
    textAlign: 'center',
    _lead: { textWrap: 'balance' }
  },
  _h2: { fontSize: '1.5rem', marginBottom: 16, $md: { fontSize: '2.25rem' } },
  _links: {
    row: 12,
    justifyContent: 'center',
    margin: [40, 0, 32]
  },
  _commands: {
    display: 'grid',
    gap: 8,
    maxWidth: 448,
    margin: [0, 'auto']
  },
  _note: { marginTop: 16, fontSize: '0.875rem', color: $.soft }
}));
