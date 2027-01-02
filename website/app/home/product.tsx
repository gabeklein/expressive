import type { Component } from '@expressive/mvc';

import { Reveal } from './reveal';
import { Section } from './section';
import { style } from './style';

const ACCENT = 'var(--purple)';
const BLUE = '#0a84ff';

function Arrow({ x }: { x: number }) {
  return (
    <path
      d={`M${x} 28h8m-3-3 3 3-3 3`}
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      opacity=".3"
    />
  );
}

const SmallerComponents = (
  <svg viewBox="0 0 80 56" width="80" height="56" fill="none">
    <rect
      x="2"
      y="7"
      width="28"
      height="42"
      rx="5"
      fill="currentColor"
      opacity=".15"
    />
    <path
      d="M8 15h16M8 24h11M8 32h16M8 41h13"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      opacity=".28"
    />
    <Arrow x={35} />
    <g fill={ACCENT} opacity=".2">
      <rect x="49" y="4" width="29" height="14" rx="4" />
      <rect x="49" y="21" width="29" height="14" rx="4" />
      <rect x="49" y="38" width="29" height="14" rx="4" />
    </g>
    <path
      d="M55 11h13M55 28h17M55 45h10"
      stroke={ACCENT}
      stroke-width="2"
      stroke-linecap="round"
    />
  </svg>
);

const MinimalBoilerplate = (
  <svg viewBox="0 0 80 56" width="80" height="56" fill="none">
    <rect
      x="4"
      y="7"
      width="72"
      height="42"
      rx="6"
      fill="currentColor"
      opacity=".15"
    />
    <text
      x="39"
      y="35"
      font-family="ui-monospace, SFMono-Regular, Menlo, monospace"
      font-size="22"
      letter-spacing="-4"
      text-anchor="middle"
      opacity=".8">
      <tspan fill="currentColor">(</tspan>
      <tspan fill={ACCENT}>[</tspan>
      <tspan fill={BLUE}>{'{'}</tspan>
      <tspan fill={BLUE}>{'}'}</tspan>
      <tspan fill={ACCENT}>]</tspan>
      <tspan fill="currentColor">)</tspan>
    </text>
  </svg>
);

const ReadableOutput = (
  <svg viewBox="0 0 80 56" width="80" height="56" fill="none">
    <path
      d="M3 12h16M8 21h8M20 21h9M2 30h14M11 39h17M5 48h4M13 48h10"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      opacity=".28"
    />
    <Arrow x={34} />
    <rect
      x="48"
      y="5"
      width="30"
      height="46"
      rx="6"
      fill={ACCENT}
      opacity=".2"
    />
    <path
      d="M54 15h15M54 23h10M54 31h18M54 39h13"
      stroke={ACCENT}
      stroke-width="2"
      stroke-linecap="round"
    />
  </svg>
);

const BuiltInSeparation = (
  <svg viewBox="0 0 80 56" width="80" height="56" fill="none">
    <rect
      x="2"
      y="7"
      width="29"
      height="42"
      rx="5"
      fill="currentColor"
      opacity=".15"
    />
    <g stroke-width="2" stroke-linecap="round" opacity=".7">
      <path d="M8 16h17" stroke={ACCENT} />
      <path d="M8 24h10" stroke={BLUE} />
      <path d="M8 32h16" stroke={ACCENT} />
      <path d="M8 40h12" stroke={BLUE} />
    </g>
    <Arrow x={37} />
    <g opacity=".2">
      <rect x="49" y="3" width="29" height="20" rx="5" fill={ACCENT} />
      <rect x="49" y="33" width="29" height="20" rx="5" fill={BLUE} />
    </g>
    <path
      d="M55 10h16M55 17h10"
      stroke={ACCENT}
      stroke-width="2"
      stroke-linecap="round"
    />
    <path
      d="M55 40h11M55 47h17"
      stroke={BLUE}
      stroke-width="2"
      stroke-linecap="round"
    />
    <path
      d="M59 25v5m-2-2 2 2 2-2M68 31v-5m-2 2 2-2 2 2"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      opacity=".45"
    />
  </svg>
);

export function Product({
  kicker,
  title,
  children
}: {
  kicker: string;
  title: Component.Node;
  children?: Component.Node;
}) {
  return (
    <Section id="product" shaded>
      <div _grid>
        <div _pitch>
          <div _kicker>{kicker}</div>
          <h2>{title}</h2>
          <p _lead>{children}</p>
        </div>
        <div _points>
          <Gain title="Smaller components" art={SmallerComponents}>
            Focus on the display logic, not coordinating features.
          </Gain>
          <Gain title="Separated concerns" art={BuiltInSeparation} delay={50}>
            Break up features so growth isn't tech debt.
          </Gain>
          <Gain title="Less Ceremony" art={MinimalBoilerplate} delay={100}>
            Normal logic, without the factories and wrappers.
          </Gain>
          <Gain title="Higher Clarity" art={ReadableOutput} delay={150}>
            Review agent output with confidence, not gymnastics.
          </Gain>
        </div>
      </div>
    </Section>
  );
}

style(Product, ($) => ({
  _grid: {
    display: 'grid',
    gap: 48,
    $xl: { gridTemplateColumns: 'minmax(26rem, 0.7fr) minmax(0, 1.3fr)' }
  },
  _pitch: {
    alignSelf: 'center',
    maxWidth: 672,
    margin: [0, 'auto'],
    textAlign: 'center',
    _lead: { textWrap: 'balance' }
  },
  _kicker: {
    marginBottom: 12,
    fontSize: '0.75rem',
    letterSpacing: '0.1em',
    textTransform: 'uppercase'
  },
  _h2: { marginBottom: 20, $md: { whiteSpace: 'nowrap' } },
  _points: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: [32, 20],
    width: '100%',
    maxWidth: 720,
    margin: [0, 'auto'],
    $sm: { gap: 32 }
  }
}));

function Gain({
  title,
  art,
  delay,
  children
}: {
  title: string;
  art: Component.Node;
  delay?: number;
  children?: Component.Node;
}) {
  return (
    <Reveal _gain delay={delay}>
      <div _art aria-hidden="true">
        {art}
      </div>
      <div _text>
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
    </Reveal>
  );
}

style(Gain, ($) => ({
  _gain: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: [12, 20],
    paddingTop: 16,
    textAlign: 'center',
    $lg: { flexDirection: 'row', textAlign: 'start' }
  },
  _art: { flex: 'none', height: 56, color: $.soft, $lg: { paddingLeft: 8 } },
  _text: { maxWidth: 216, $lg: { flex: 1 } },
  _h3: { marginBottom: 4, fontSize: '1rem', fontWeight: 600 },
  _p: {
    fontSize: '0.875rem',
    lineHeight: 1.625,
    textWrap: 'balance',
    color: $.soft,
    $sm: { fontSize: '1rem' }
  }
}));
