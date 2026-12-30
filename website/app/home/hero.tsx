import { Link } from '@expressive/web';
import { Component, ref } from '@expressive/mvc';

import { fade } from '../style';
import { Copy } from './copy';
import { Counter } from './counter';
import { style } from './style';

const size = __SIZES__?.['react: typical app'];
const version = __VERSIONS__['@expressive/react'];

export function Hero() {
  return (
    <section id="hero">
      <Aurora />
      <div _grid>
        <div _pitch>
          <h1>
            <span _kicker>Class-based state for React</span>
            <span _title>
              Structure without
              <br />
              all the baggage.
            </span>
          </h1>
          <p>
            Expressive MVC moves data, behavior, and lifecycle into focused
            classes. Components stay small, application logic stays readable,
            and every feature takes less code to build, test, and change.
          </p>
        </div>
        <div _demo>
          <Counter />
        </div>
        <div>
          <div _links>
            <Start />
          </div>
          <div _commands>
            <Copy
              label="Add to your app"
              command="npm install @expressive/mvc @expressive/react"
            />
            <Copy
              label="Ask your agent"
              command="npx skills add gabeklein/expressive"
            />
          </div>
          <p _note>
            Drops into React you already have - not a framework, no rewrite.
          </p>
          <p _facts>
            {__TESTS__.toLocaleString('en-US')} tests · 100% coverage
            {size && ` · ${(size / 1024).toFixed(1)} kB min+gzip`} · v{version}
          </p>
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
    }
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
    _p: { maxWidth: 576, color: $.soft, $lg: { marginRight: 20 } }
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
  _demo: { minWidth: 0, $lg: { gridArea: '1 / 2 / span 2' } },
  _links: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
    margin: [64, 0, 32],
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
export function Start({ last }: { last?: boolean }) {
  return (
    <>
      <Link _link _main _large={last} to="/mvc/getting-started">
        Get Started
      </Link>
      <Link _link _large={last} to="/mvc/introduction">
        View Docs
      </Link>
      {!last && (
        <Link _link to="/examples">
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

/** Light behind the hero, falling away as the page scrolls. */
class Aurora extends Component {
  layer = ref<HTMLDivElement>((layer) => {
    let frame = 0;

    const update = () => {
      frame = 0;
      layer.style.transform = `translateY(${scrollY * 0.4}px)`;
      layer.style.opacity = String(
        Math.max(0, 1 - scrollY / (innerHeight * 0.9))
      );
    };

    const scroll = () => {
      frame ||= requestAnimationFrame(update);
    };

    addEventListener('scroll', scroll, { passive: true });
    update();

    return () => {
      removeEventListener('scroll', scroll);
      cancelAnimationFrame(frame);
    };
  });

  render() {
    return (
      <div _layer ref={this.layer} aria-hidden="true">
        <div _glow _first />
        <div _glow _second />
        <div _glow _third />
      </div>
    );
  }
}

style(Aurora, ($) => ({
  _layer: {
    position: 'absolute',
    inset: 0,
    overflow: 'hidden',
    maskImage: 'linear-gradient(to bottom, black, black 60%, transparent)'
  },
  _glow: {
    position: 'absolute',
    borderRadius: 99999,
    filter: 'blur(64px)',
    animation: 'drift 18s ease-in-out infinite alternate',
    opacity: 0.4,
    $sm: { opacity: 1 },
    $still: { animation: 'none' }
  },
  _first: {
    top: -192,
    left: -160,
    width: 576,
    height: 576,
    background: fade($.purple, 20)
  },
  _second: {
    top: 64,
    right: -160,
    width: 672,
    height: 672,
    background: fade($.purple, 10),
    animationDelay: -9000
  },
  _third: {
    bottom: -224,
    left: '33%',
    width: 512,
    height: 512,
    background: fade($.purple, 15),
    animationDelay: -17000
  }
}));
