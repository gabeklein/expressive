import { Link } from '@expressive/web';
import { Component } from '@expressive/mvc';

import { Actions } from './actions';
import { LABELS, plainly } from './examples';
import { Frame } from './frame';
import { Footer } from './home/footer';
import { Hero, Start } from './home/hero';
import './home/home.css';
import { Open } from './home/open';
import { Section } from './home/section';
import { style } from './home/style';

interface Props {
  /** The section's name, as in `/name`. */
  name: string;
  /** The package it installs. */
  of: string;
  kicker: string;
  title: Component.Node;
  about: string;
  install: string;
  /** Where to start, if not on a page of its own. */
  start?: string;
  /** What its opening glows in, in place of the site's violet. */
  glow?: string;
  /** The first of its examples. */
  examples?: string;
  /** Beside the pitch. */
  demo: Component.Node;
  children?: Component.Node;
}

/** A section's home page, made of what the site's own is. */
export function Landing({
  name,
  of,
  kicker,
  title,
  about,
  install,
  start = `/${name.toLowerCase()}/getting-started`,
  glow = '#7864f7',
  examples = '',
  demo,
  children
}: Props) {
  const heading = `Expressive ${name} - ${kicker}`;
  const version = __VERSIONS__[of];
  const released = version != '0.0.0' && `v${version}`;

  return (
    <div
      style={{ '--glow': `color-mix(in oklab, ${glow} 50%, transparent)` }}>
      <title>{heading}</title>
      <meta name="description" content={about} />
      <meta property="og:title" content={heading} />
      <meta property="og:description" content={about} />
      <main>
        <Hero
          brief
          kicker={kicker}
          title={title}
          about={about}
          install={install}
          links={
            <Start
              start={start}
              docs=""
              examples={examples}
              label="How to get started"
            />
          }
          facts={[of, released, 'MIT'].filter(Boolean).join(' · ')}>
          {demo}
        </Hero>
        {children}
      </main>
      <Footer name={`Expressive ${name}`} docs={start} />
    </div>
  );
}

/** A point made beside what shows it - `flip` puts that first. */
export function Feature({
  title,
  about,
  to,
  more,
  shaded,
  flip,
  children
}: {
  title: string;
  about: string;
  /** Where there is more to read, and what that is called. */
  to: string;
  more: string;
  shaded?: boolean;
  flip?: boolean;
  children?: Component.Node;
}) {
  return (
    <Section shaded={shaded}>
      <div _grid _flip={flip}>
        <div _pitch>
          <h2>{title}</h2>
          <p _lead>{about}</p>
          <Link _more to={to}>
            {more} →
          </Link>
        </div>
        <div _shown>{children}</div>
      </div>
    </Section>
  );
}

style(Feature, ($) => ({
  _grid: {
    display: 'grid',
    gap: [32, 56],
    $lg: { gridTemplateColumns: '2fr 3fr', alignItems: 'center' }
  },
  _pitch: { minWidth: 0 },
  _shown: { minWidth: 0 },
  _h2: { marginBottom: 16, textWrap: 'balance' },
  _more: {
    display: 'inline-block',
    marginTop: 20,
    fontWeight: 500,
    color: $.accent,
    ':hover': { textDecoration: 'underline', textUnderlineOffset: 3 }
  },
  _flip: {
    $lg: { gridTemplateColumns: '3fr 2fr', _pitch: { order: 1 } }
  }
}));

/** An example running in place. */
export class Running extends Component {
  of = '';
  height = 280;
  runs = 0;

  /** Only ever taller, so the page below holds still. */
  fit(height: number) {
    this.height = Math.max(this.height, Math.ceil(height) + 2);
  }

  render() {
    const { fit, height, is, of, runs } = this;

    return (
      <>
        <div _stage style={{ height: `${height}px` }}>
          <Frame
            key={runs}
            of={of}
            label={plainly(LABELS[of])}
            fit={fit}
          />
          <Actions of={of} restart={() => is.runs++} />
        </div>
        <Open example={of} />
      </>
    );
  }
}

style(Running, ($) => ({
  _stage: {
    position: 'relative',
    overflow: 'hidden',
    background: $.raised,
    edge: true,
    borderRadius: $.radius
  }
}));

/** Pages to go on to. */
export function Ways({
  title,
  shaded,
  of
}: {
  title: string;
  shaded?: boolean;
  of: { to: string; label: string; about: string }[];
}) {
  return (
    <Section shaded={shaded}>
      <h2>{title}</h2>
      <div _list>
        {of.map(({ to, label, about }) => (
          <Link _way key={to} to={to}>
            <strong>{label}</strong>
            <span>{about}</span>
          </Link>
        ))}
      </div>
    </Section>
  );
}

style(Ways, ($) => ({
  _h2: { marginBottom: 24, $md: { marginBottom: 40 } },
  _list: {
    display: 'grid',
    gap: 16,
    $md: { gridTemplateColumns: '1fr 1fr' },
    $lg: {
      ':has(> :nth-child(3):last-child)': { gridTemplateColumns: 'repeat(3, 1fr)' }
    }
  },
  _way: {
    display: 'grid',
    gap: 4,
    padding: 20,
    background: $.paper,
    edge: true,
    borderRadius: 12,
    transition: { background: 150 },
    ':hover': { background: $.fill }
  },
  _strong: { fontWeight: 600 },
  _span: { color: $.soft }
}));
