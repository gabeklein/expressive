import './home.css';

import { Link } from '@expressive/web';

import { Ways } from '../landing';
import { Background } from './background';
import { Batteries } from './batteries';
import { Begin } from './begin';
import { Aside, Comparison } from './comparison';
import { Complicated } from './complicated';
import { Counter } from './counter';
import { Footer } from './footer';
import { Hero, Start } from './hero';
import { Product } from './product';
import { Proof } from './proof';
import expressive from './snippets/app/expressive.tsx?snippet';
import hono from './snippets/app/hono.tsx?snippet';
import next from './snippets/app/next.tsx?snippet';
import narrow from './snippets/app/counter-narrow.tsx?snippet';
import wide from './snippets/app/counter.tsx?snippet';
import { Vibe } from './vibe';

const TITLE = 'Expressive - The full stack, made of classes';
const ORIGIN = 'https://expressive.dev';
const ABOUT =
  'A full-stack framework where pages, routes, data and jobs are all one kind of class';
const CARD = `${ORIGIN}/brand/og.png`;
const INSTALL = 'npm install @expressive/web @expressive/mvc';
const START = '/web/getting-started';

const TOOLS = [
  'react-router @tanstack/react-query zustand react-hook-form zod @hookform/resolvers swr immer',
  'next hono express drizzle-orm drizzle-kit prisma @trpc/server @trpc/client superjson dotenv',
  'tailwindcss styled-components clsx class-variance-authority @radix-ui/react-dialog react-email next-mdx-remote xstate react-error-boundary'
];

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
          install={INSTALL}
          label="Start an app"
          links={<Start start={START} docs="/web" />}
          note={
            <>
              Already have a React app?{' '}
              <Link to="/react">Bring just the classes.</Link>
            </>
          }
          facts={[
            `${__TESTS__.toLocaleString('en-US')} tests`,
            '100% coverage',
            `v${__VERSIONS__['@expressive/web']}`,
            'MIT'
          ].join(' · ')}>
          <Counter wide={wide} narrow={narrow} />
        </Hero>
        <Complicated wrap title="Full-stack has gotten complicated" of={TOOLS}>
          Every feature brings a library, and every library its own idea of
          state, loading and errors. Much of the work is getting them to agree.
        </Complicated>
        <Product
          kicker="What Expressive is"
          title={
            <>
              One kind of class,
              <br />
              from table to screen.
            </>
          }>
          A page is a class. So is a database row, a route and a job.
          They hold state, find each other and clean up in the same way, so what
          you learn for one works for all of them.
        </Product>
        <Comparison
          kicker="For a whole app"
          title="The same app."
          ending="Fewer moving parts."
          about="Notes in a SQLite database: list them, add one, check it off. Every version runs, and shows all of its code but setup files. None has a login."
          of={{ Notes: expressive, 'Next.js': next, 'Hono + Query': hono }}>
          <Aside>
            One class, Note, is the table, the server's rules and the row on
            screen. Checking it off saves it and updates that row alone. There
            is no endpoint, query key or cache to look after.
          </Aside>
        </Comparison>
        <Batteries />
        <Proof />
        <Vibe />
        <Ways
          title="Start where you need it."
          of={[
            {
              to: '/web',
              label: 'The whole app',
              about: 'Pages, server calls and a build, from one install'
            },
            {
              to: '/react',
              label: 'State for React',
              about: 'One feature at a time, in the app you already have'
            },
            {
              to: '/orm',
              label: 'Data',
              about: 'SQLite or Postgres in any Node or Bun service'
            },
            {
              to: '/dom',
              label: 'Rendering and styles',
              about: 'Components without React, and the same JSX for email'
            }
          ]}
        />
        <Begin
          title="One file is an app."
          about="Export a component from app/index.tsx and run npx expressive dev."
          label="Start an app"
          install={INSTALL}
          start={START}
          docs="/web"
          ask="Ask your agent if Expressive is right for you.">
          Expressive is young: every package is before 1.0, and minor versions
          can break things.
        </Begin>
      </main>
      <Footer name="Expressive" docs="/web" />
    </>
  );
}
