import './home.css';

import { Background } from './background';
import { Basics } from './basics';
import { Batteries } from './batteries';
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

const version = __VERSIONS__['@expressive/web'];

const TITLE = 'Expressive - The full stack, made of classes';
const ORIGIN = 'https://expressive.dev';
const ABOUT =
  'A full-stack framework where pages, routes, data and jobs are all one kind of class';
const CARD = `${ORIGIN}/brand/og.png`;

const SCHEMA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      name: 'Expressive',
      url: 'https://expressive.dev',
      logo: 'https://expressive.dev/brand/icon-512.png',
      description: ABOUT,
      sameAs: [
        'https://github.com/gabeklein/expressive',
        'https://www.npmjs.com/package/@expressive/web'
      ]
    },
    {
      '@type': 'WebSite',
      name: 'Expressive',
      url: 'https://expressive.dev',
      description:
        'Documentation and interactive examples for Expressive, a full-stack framework made of classes.'
    }
  ]
};

export default function Home() {
  return (
    <>
      <title>{TITLE}</title>
      <meta name="description" content={ABOUT} />
      <meta property="og:title" content={TITLE} />
      <meta property="og:description" content={ABOUT} />
      <meta property="og:image" content={CARD} />
      <meta property="og:image:width" content="2400" />
      <meta property="og:image:height" content="1260" />
      <meta property="og:type" content="website" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={TITLE} />
      <meta name="twitter:description" content={ABOUT} />
      <meta name="twitter:image" content={CARD} />
      <script type="application/ld+json" innerHTML={JSON.stringify(SCHEMA)} />
      <Background />
      <main>
        <Hero
          kicker="The full stack, made of classes"
          title={
            <>
              Structure without
              <br />
              all the baggage.
            </>
          }
          about="Expressive is a framework for whole apps. Pages, routes, data and jobs are all one kind of class, so there is less to install, less to wire together, and less code in every feature."
          label="Start an app"
          install="npm install @expressive/web @expressive/mvc"
          links={<Start />}
          note={
            <>
              Already have a React app?{' '}
              <a href="#react">Bring just the classes.</a>
            </>
          }
          facts={`${__TESTS__.toLocaleString('en-US')} tests · 100% coverage · v${version} · MIT`}>
          <Counter />
        </Hero>
        <Batteries />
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
