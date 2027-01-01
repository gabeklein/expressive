import { Copy } from './copy';
import { Start } from './hero';
import { Section } from './section';
import { style } from './style';

export function Begin() {
  return (
    <Section id="cta">
      <div _center>
        <h2>Move just one feature out of hooks.</h2>
        <p _lead>Start with one, leave the rest. See how it feels.</p>
        <div _links>
          <Start last />
        </div>
        <div _commands>
          <Copy
            label="Add to your app"
            command="npm install @expressive/mvc @expressive/react"
          />
          <Copy
            label="Ask your agent if MVC is right for you."
            command="npx skills add gabeklein/expressive"
          />
        </div>
        <p _note>
          The agent skill gives your coding agent the full API and best
          practices.
        </p>
      </div>
    </Section>
  );
}

style(Begin, ($) => ({
  _center: { maxWidth: 672, margin: [0, 'auto'], textAlign: 'center' },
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
