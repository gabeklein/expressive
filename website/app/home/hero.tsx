import { Link } from '@expressive/web';
import type { Component } from '@expressive/mvc';

import { fade } from '../style';
import { Copy } from './copy';
import { style } from './style';

const GLOW = 'var(--glow, var(--purple))';

interface Props {
  kicker: string;
  /** Shown on lines of its own. */
  title: Component.Node;
  about: string;
  /** What installs it. */
  install: string;
  /** What installing it does. */
  label?: string;
  links: Component.Node;
  note?: Component.Node;
  facts: string;
  /** Smaller, for a page below the site's own. */
  brief?: boolean;
  /** Beside the pitch. */
  children?: Component.Node;
}

/** What a home page opens with. */
export function Hero({
  kicker,
  title,
  about,
  install,
  label = 'Add to your app',
  links,
  note,
  facts,
  brief,
  children
}: Props) {
  return (
    <section id="hero" _brief={brief}>
      <Aurora />
      <div _grid>
        <div _pitch>
          <h1>
            <span _kicker>{kicker}</span>
            <span _title>{title}</span>
          </h1>
          <p>{about}</p>
        </div>
        <div _demo>{children}</div>
        <div _start>
          <div _links>{links}</div>
          <div _commands>
            <Copy label={label} command={install} />
            {!brief && (
              <Copy
                label="Ask your agent"
                command="npx skills add gabeklein/expressive"
              />
            )}
          </div>
          {note && <p _note>{note}</p>}
          <p _facts>{facts}</p>
        </div>
      </div>
    </section>
  );
}

style(Hero, ($) => ({
  _section: {
    position: 'relative',
    padding: [0, 24],
    $lg: {
      row: true,
      minHeight: 'calc(100vh - 56px)',
      padding: [0, 50]
    },
    $xl: { paddingInlineStart: 'calc(50px + var(--side, 0px))' }
  },
  _grid: {
    position: 'relative',
    display: 'grid',
    gap: 24,
    width: '100%',
    maxWidth: 768,
    margin: [0, 'auto'],
    padding: [56, 0, 64],
    $sm: { padding: [72, 0, 80] },
    $lg: {
      gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 0.92fr)',
      alignItems: 'center',
      gap: 48,
      maxWidth: 1020,
      padding: [96, 0]
    }
  },
  _pitch: {
    minWidth: 0,
    $lg: { alignSelf: 'end' },
    _p: { maxWidth: 576, color: $.soft, textWrap: 'pretty', $lg: { marginRight: 20 } }
  },
  _h1: { face: 'inherit', marginBottom: 24, whiteSpace: 'nowrap' },
  _kicker: {
    display: 'block',
    fontSize: 'clamp(1rem, 4.7vw, 1.4rem)',
    fontWeight: 600,
    lineHeight: 1.05,
    color: fade($.ink, 70)
  },
  _title: {
    display: 'block',
    marginTop: 16,
    fontSize: 'clamp(1.9rem, 9.5vw, 3rem)',
    lineHeight: 0.98,
    $lg: { lineHeight: 1.05 }
  },
  _start: { minWidth: 0, $lg: { alignSelf: 'start' } },
  _demo: { minWidth: 0, $lg: { gridArea: '1 / 2 / span 2' } },
  _brief: {
    $lg: { minHeight: 0 },
    _grid: { $lg: { padding: [72, 0] } },
    _title: { fontSize: 'clamp(1.75rem, 8.5vw, 2.5rem)' }
  },
  _links: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
    margin: [24, 0, 32],
    $lg: { justifyContent: 'start', marginTop: 0 }
  },
  _commands: {
    display: 'grid',
    gap: 8,
    maxWidth: 448,
    margin: [0, 'auto'],
    $lg: { margin: 0 }
  },
  _note: {
    maxWidth: 448,
    margin: [16, 'auto', 0],
    textAlign: 'center',
    fontSize: '0.875rem',
    color: $.soft,
    $lg: { marginInline: 0 }
  },
  _facts: {
    maxWidth: 448,
    margin: [8, 'auto', 0],
    textAlign: 'center',
    fontFamily: $.mono,
    fontSize: '0.75rem',
    color: fade($.soft, 80),
    $lg: { marginInline: 0 }
  }
}));

/** Where to go first - `last` on the page, larger and without the examples. */
export function Start({
  start = '/mvc/getting-started',
  docs = '/mvc/introduction',
  examples = '/examples',
  label = 'Get Started',
  last
}: {
  start?: string;
  docs?: string;
  examples?: string;
  label?: string;
  last?: boolean;
}) {
  return (
    <>
      <Link _link _main _large={last} to={start}>
        {label}
      </Link>
      {docs && (
        <Link _link _large={last} to={docs}>
          View Docs
        </Link>
      )}
      {examples && !last && (
        <Link _link to={examples}>
          See Examples
        </Link>
      )}
    </>
  );
}

style(Start, ($) => ({
  _link: {
    pill: [10, 20],
    fontSize: '0.875rem',
    fontWeight: 500,
    edge: true,
    transition: { opacity: 200, background: 200 },
    ':hover': { background: $.fill }
  },
  _main: {
    color: $.paper,
    background: $.ink,
    borderColor: 'transparent',
    ':hover': { background: $.ink, opacity: 0.9 }
  },
  _large: { padding: [12, 24], fontSize: '1rem' }
}));

/** How far past its edge a light reaches. */
const REACH = 192;

/** A disc under a 64px blur, painted once rather than filtered every frame. */
const light = (strength: number) => {
  const stops = [
    [320, 1],
    [256, 0.84],
    [224, 0.69],
    [192, 0.5],
    [160, 0.31],
    [128, 0.16],
    [96, 0.067],
    [64, 0.023],
    [0, 0]
  ].map(([from, part]) => {
    const color = part ? fade(GLOW, strength * part) : 'transparent';

    return `${color} calc(100% - ${from}px)`;
  });

  return `radial-gradient(closest-side, ${stops})`;
};

/** Light behind the hero, falling away as the page scrolls. */
function Aurora() {
  return (
    <div _layer aria-hidden="true">
      <div _glow _first />
      <div _glow _second />
      <div _glow _third />
      <div _veil />
    </div>
  );
}

style(Aurora, ($) => ({
  _layer: {
    position: 'absolute',
    inset: 0,
    overflow: 'hidden',
    zIndex: -2,
    contentVisibility: 'auto'
  },
  _glow: {
    position: 'absolute',
    margin: -REACH,
    willChange: 'transform',
    animationName: 'drift',
    animationDuration: '18s, auto',
    animationTimingFunction: 'ease-in-out, linear',
    animationIterationCount: 'infinite, 1',
    animationDirection: 'alternate, normal',
    animationFillMode: 'none, both',
    opacity: 0.4,
    $sm: { opacity: 1 },
    '@supports (animation-timeline: scroll())': {
      animationName: 'drift, recede',
      animationTimeline: 'auto, scroll(root)',
      animationRange: 'normal, 0 90vh'
    },
    $still: { animationName: 'none' }
  },
  _first: {
    top: -192,
    left: 'calc(var(--side, 0px) - 160px)',
    width: 576 + REACH * 2,
    height: 576 + REACH * 2,
    background: light(20)
  },
  _second: {
    top: 64,
    right: -160,
    width: 672 + REACH * 2,
    height: 672 + REACH * 2,
    background: light(10),
    animationDelay: '-9s, 0s'
  },
  _third: {
    bottom: -224,
    left: '33%',
    width: 512 + REACH * 2,
    height: 512 + REACH * 2,
    background: light(15),
    animationDelay: '-17s, 0s'
  },
  /** Ends the lights with the hero, where a mask would cost every frame. */
  _veil: {
    position: 'absolute',
    inset: 0,
    background: `linear-gradient(to bottom, ${fade($.paper, 0)} 60%, ${$.paper})`
  }
}));
