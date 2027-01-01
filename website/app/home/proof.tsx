import { Section } from './section';
import { style } from './style';

const FIGURES = [
  { before: '559', after: '236', of: 'packages installed, with dev tools' },
  { before: '411 kB', after: '79 kB', of: 'JavaScript on the home page, gzipped' },
  { before: '912 ms', after: '600 ms', of: 'to its largest paint, on slow 4G and a slow CPU' }
];

export function Proof() {
  return (
    <Section id="proof">
      <div _head>
        <h2>This site runs on Expressive.</h2>
        <p _lead>
          It was a React app on React Router, Fumadocs and Tailwind. The pages
          and design stayed the same, measured before and after the move.
        </p>
      </div>
      <dl>
        {FIGURES.map(({ before, after, of }) => (
          <div _figure key={of}>
            <dt>{of}</dt>
            <dd>
              <s>{before}</s> {after}
            </dd>
          </div>
        ))}
      </dl>
      <p _source>
        <a href="https://github.com/gabeklein/expressive/pull/978">
          How it was measured, and what got slower →
        </a>
      </p>
    </Section>
  );
}

style(Proof, ($) => ({
  _head: { maxWidth: 672, marginBottom: 48 },
  _h2: { marginBottom: 16 },
  _dl: {
    display: 'grid',
    gap: 32,
    margin: 0,
    $md: { gridTemplateColumns: 'repeat(3, 1fr)' }
  },
  _figure: { display: 'flex', flexDirection: 'column-reverse', gap: 4 },
  _dt: { color: $.soft },
  _dd: {
    margin: 0,
    fontSize: '1.75rem',
    fontWeight: 600,
    whiteSpace: 'nowrap'
  },
  _s: { marginInlineEnd: 8, fontWeight: 400, color: $.soft },
  _source: {
    marginTop: 40,
    fontSize: '0.875rem',
    fontWeight: 500,
    color: $.soft,
    ':hover': { color: $.ink }
  }
}));
