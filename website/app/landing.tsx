import type { Component } from '@expressive/mvc';
import { Link } from '@expressive/web';

import { Copy } from './home/copy';
import { Footer } from './home/footer';
import { style } from './home/style';

interface Props {
  name: string;
  title: string;
  about: string;
  /** Where to begin, and the command which installs it. */
  start: string;
  install: string;
  children?: Component.Node;
}

/** A section's front page - its pitch, over content the section writes in MDX. */
export function Landing({
  name,
  title,
  about,
  start,
  install,
  children
}: Props) {
  const heading = `${name} - Expressive MVC`;

  return (
    <>
      <title>{heading}</title>
      <meta name="description" content={about} />
      <meta property="og:title" content={heading} />
      <meta property="og:description" content={about} />
      <main>
        <header>
          <div _kicker>{name}</div>
          <h1>{title}</h1>
          <p _lead>{about}</p>
          <div _start>
            <Link _go to={start}>
              Get Started
            </Link>
            <div _copy>
              <Copy label="Install" command={install} />
            </div>
          </div>
        </header>
        <article>{children}</article>
      </main>
      <Footer />
    </>
  );
}

style(Landing, ($) => ({
  _main: { maxWidth: 960, margin: [0, 'auto'], padding: [64, 24, 96] },
  _header: { maxWidth: 680, marginBottom: 64 },
  _kicker: {
    marginBottom: 12,
    fontFamily: $.mono,
    fontSize: '0.875rem',
    color: $.accent
  },
  _h1: {
    face: 'clamp(2rem, 7vw, 3rem)',
    marginBottom: 20,
    lineHeight: 1.05,
    textWrap: 'balance'
  },
  _start: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 16,
    marginTop: 32
  },
  _go: {
    pill: [12, 24],
    fontWeight: 500,
    color: $.paper,
    background: $.ink,
    ':hover': { opacity: 0.9 }
  },
  _copy: { flex: 1, minWidth: 'min(280px, 100%)' },
  _article: { lineHeight: 1.75 }
}));
