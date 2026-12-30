import './home.css';

import { Background } from './background';
import { Basics } from './basics';
import { Begin } from './begin';
import { Benefits } from './benefits';
import { Comparison } from './comparison';
import { Complicated } from './complicated';
import { Context } from './context';
import { Counter } from './counter';
import { Footer } from './footer';
import { Hero, Start } from './hero';
import { Product } from './product';
import { Vibe } from './vibe';
import { Viewed } from './viewed';

const size = __SIZES__?.['react: typical app'];
const version = __VERSIONS__['@expressive/react'];

const NAME = 'Expressive MVC';
const ORIGIN = 'https://expressive.dev';
const ABOUT =
  'Cleaner React state with smaller components and fewer lines per feature';
const CARD = `${ORIGIN}/brand/og.png`;

const SCHEMA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      name: 'Expressive MVC',
      url: 'https://expressive.dev',
      logo: 'https://expressive.dev/brand/icon-512.png',
      description:
        'Class-based reactive state management for React. Define state and logic as plain classes; components update when the values they read change.',
      sameAs: [
        'https://github.com/gabeklein/expressive',
        'https://www.npmjs.com/package/@expressive/react'
      ]
    },
    {
      '@type': 'WebSite',
      name: 'Expressive MVC',
      url: 'https://expressive.dev',
      description:
        'Documentation and interactive examples for Expressive MVC, class-based reactive state management for React.'
    }
  ]
};

export default function Home() {
  return (
    <>
      <title>{NAME}</title>
      <meta name="description" content={ABOUT} />
      <meta property="og:title" content={NAME} />
      <meta property="og:description" content={ABOUT} />
      <meta property="og:image" content={CARD} />
      <meta property="og:image:width" content="2400" />
      <meta property="og:image:height" content="1260" />
      <meta property="og:type" content="website" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={NAME} />
      <meta name="twitter:description" content={ABOUT} />
      <meta name="twitter:image" content={CARD} />
      <script type="application/ld+json" innerHTML={JSON.stringify(SCHEMA)} />
      <Background />
      <main>
        <Hero
          kicker="Class-based state for React"
          title={
            <>
              Structure without
              <br />
              all the baggage.
            </>
          }
          about="Expressive MVC moves data, behavior, and lifecycle into focused classes. Components stay small, application logic stays readable, and every feature takes less code to build, test, and change."
          install="npm install @expressive/mvc @expressive/react"
          links={<Start />}
          note="Drops into React you already have - not a framework, no rewrite."
          facts={[
            `${__TESTS__.toLocaleString('en-US')} tests`,
            '100% coverage',
            size && `${(size / 1024).toFixed(1)} kB min+gzip`,
            `v${version}`
          ]
            .filter(Boolean)
            .join(' · ')}>
          <Counter />
        </Hero>
        <Complicated />
        <Product />
        <Comparison />
        <Vibe />
        <Context />
        <Viewed />
        <Basics />
        <Benefits />
        <Begin />
      </main>
      <Footer />
    </>
  );
}
