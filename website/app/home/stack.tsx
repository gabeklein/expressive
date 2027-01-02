import { Link } from '@expressive/web';
import { Component } from '@expressive/mvc';

import { Segments } from '../segments';
import { Inbox, Ordered, Plans, Shared, Tasks } from './live';
import { Routed } from './routed';
import { Section } from './section';
import { Snippet } from './snippet';
import data from './snippets/stack/data.ts?snippet';
import email from './snippets/stack/email.tsx?snippet';
import job from './snippets/stack/job.ts?snippet';
import page from './snippets/stack/page.tsx?snippet';
import server from './snippets/stack/server.ts?snippet';
import look from './snippets/stack/style.tsx?snippet';
import { style } from './style';

interface Layer {
  title: string;
  about: string;
  source: typeof data;
  live: Component.Node;
  to: string;
}

const LAYERS: Record<string, Layer> = {
  Data: {
    title: 'A table is a class.',
    about: 'Its fields are the columns. A row is an object you can change, and a change is saved.',
    source: data,
    live: <Tasks />,
    to: '/orm'
  },
  Server: {
    title: 'The server is an import.',
    about: 'Call it like any other function, types and all.',
    source: server,
    live: <Shared />,
    to: '/web/server-calls'
  },
  Pages: {
    title: 'The menu is the routes.',
    about: 'Nest them as the address does, and the links are made for you.',
    source: page,
    live: <Routed />,
    to: '/url'
  },
  Styles: {
    title: 'The look lives with the markup.',
    about: 'Plain objects beside the component, and no class names to invent.',
    source: look,
    live: <Plans />,
    to: '/dom/styling'
  },
  Email: {
    title: 'An email is one kind of component.',
    about: 'The same JSX as the app, made safe for an inbox.',
    source: email,
    live: <Inbox />,
    to: '/dom/email'
  },
  Jobs: {
    title: 'A job is a class.',
    about:
      'Each method is a step, and a failure takes back the ones before it.',
    source: job,
    live: <Ordered />,
    to: '/examples/steps/checkout'
  }
};

const LABELS = Object.keys(LAYERS);

/** Each layer of an app, a few lines beside what they do. */
export class Stack extends Component {
  shown = 0;

  render() {
    const { is, shown } = this;

    return (
      <Section id="stack">
        <div _bar>
          <Segments labels={LABELS} at={shown} pick={(i) => (is.shown = i)} />
        </div>
        <div _layers>
          {LABELS.map((label, i) => (
            <div _layer _off={i != shown} inert={i != shown} key={label}>
              <View {...LAYERS[label]} />
            </div>
          ))}
        </div>
      </Section>
    );
  }
}

style(Stack, {
  _bar: { display: 'flex', justifyContent: 'center', marginBottom: 40 },
  /** All in one place where they are side by side, so the page below holds still. */
  _layers: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' },
  _layer: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    alignContent: 'start',
    gridArea: '1 / 1',
    transition: { opacity: 200 },
    $md: { gridTemplateRows: 'auto 1fr auto', alignContent: 'stretch' }
  },
  _off: {
    display: 'none',
    $md: { display: 'grid', visibility: 'hidden', opacity: 0 }
  }
});

function View({ about, live, source, title, to }: Layer) {
  return (
    <>
      <div _head>
        <h2>{title}</h2>
        <p _lead>{about}</p>
      </div>
      <div _pair>
        <Snippet of={source} />
        <div _live>{live}</div>
      </div>
      <div _more>
        <Link _link to={to}>
          See more →
        </Link>
      </div>
    </>
  );
}

style(View, ($) => ({
  _head: {
    maxWidth: 672,
    margin: [0, 'auto', 40],
    textAlign: 'center',
    _lead: { textWrap: 'balance' }
  },
  _h2: { marginBottom: 12 },
  _pair: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: 20,
    width: '100%',
    maxWidth: 960,
    margin: [0, 'auto'],
    $md: { gridTemplateColumns: 'minmax(0, 1.25fr) minmax(0, 1fr)' }
  },
  _live: { edge: true, borderRadius: $.radius },
  _more: { marginTop: 20, textAlign: 'center' },
  _link: {
    fontSize: '0.875rem',
    fontWeight: 500,
    color: $.soft,
    ':hover': { color: $.ink }
  }
}));
