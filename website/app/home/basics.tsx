import { get, ref, Component } from '@expressive/mvc';
import { Route } from '@expressive/web';

import { Segments } from '../segments';
import { Open } from './open';
import { Section } from './section';
import { Snippet } from './snippet';
import async from './snippets/basics/async.tsx?snippet';
import computed from './snippets/basics/computed.tsx?snippet';
import forms from './snippets/basics/forms.tsx?snippet';
import instructions from './snippets/basics/instructions.tsx?snippet';
import molecules from './snippets/basics/molecules.tsx?snippet';
import shared from './snippets/basics/shared.tsx?snippet';
import testing from './snippets/basics/testing.tsx?snippet';
import { style } from './style';

interface Topic {
  title: Component.Node;
  about: Component.Node;
  source: typeof async;
  example?: string;
}

const TOPICS: Record<string, Topic> = {
  Async: {
    title: 'Async without ceremony',
    example: 'essentials/async',
    source: async,
    about: (
      <>
        Accessing <code>set(async)</code> suspends until it resolves. A{' '}
        <code>Component</code> can define its own <code>fallback</code> and even
        error boundary via <code>catch()</code> - no <code>isPending</code>, no
        thunks.
      </>
    )
  },
  Computed: {
    title: 'Derived state with getters',
    source: computed,
    about: (
      <>
        Put the formula where the data lives. Getters are memoized and
        dependency-tracked, so render stays simple without <code>useMemo</code>,
        selectors, or dependency arrays.
      </>
    )
  },
  Molecules: {
    title: 'Components customized by subclass',
    example: 'component/subcomponents',
    source: molecules,
    about: (
      <>
        A base owns structure and behavior; PascalCase subcomponents are seams a
        subclass overrides for appearance. Your own behavior-complete widgets -
        Table, Toast, Picker - all without config soup or shadcn.
      </>
    )
  },
  Forms: {
    title: 'Forms from just fields',
    example: 'featured/forms',
    source: forms,
    about: (
      <>
        One field per input, one method for submit. A tiny base class you own
        binds the inputs - no <code>register</code>, resolvers, or{' '}
        <code>{'<Controller>'}</code>.
      </>
    )
  },
  Shared: {
    title: 'App-wide state, provided once.',
    example: 'composition/globals',
    source: shared,
    about: (
      <>
        Let one component at the top own the session, theme, or viewport - no{' '}
        <code>render()</code> needed, it wraps the app. Any component below
        finds each with <code>.get()</code> - no store, no Provider per value,
        no prop drilling.
      </>
    )
  },
  Testing: {
    title: 'Testable logic, without the DOM.',
    source: testing,
    about: (
      <>
        <code>Model</code> and <code>Component</code> instances are plain
        objects - create with <code>.new()</code>, call methods, assert on
        properties. Test whole workflows with only <code>expect</code> - no{' '}
        <code>act()</code>, not even React.
      </>
    )
  },
  Instructions: {
    title: 'Fields with special behavior.',
    source: instructions,
    about: (
      <>
        Instructions are property initializers with runtime behavior. You still
        read them like fields; the initializer decides what kind of field it is.
        Make your own too, with <code>def</code>.
      </>
    )
  }
};

const LABELS = Object.keys(TOPICS);

/** Topics, one at a time - the one a `#slug` names, if it names one. */
export class Basics extends Component {
  shown = 0;
  stuck = false;
  route = get(Route);
  section = ref<HTMLDivElement>();
  bar = ref<HTMLDivElement>();

  protected new() {
    this.get(({ route }) => route.router.get(({ hash }) => this.find(hash)));
    this.get(() => {
      const check = () =>
        (this.stuck = this.bar.current!.getBoundingClientRect().top <= 56);

      check();
      addEventListener('scroll', check, { passive: true });
      return () => removeEventListener('scroll', check);
    });
  }

  /** Fonts still to load would move what was scrolled to. */
  async find(hash: string) {
    const at = LABELS.findIndex((label) => `#${label.toLowerCase()}` == hash);

    if (at < 0) return;

    this.shown = at;
    await document.fonts.ready;
    this.section.current?.scrollIntoView({ behavior: 'smooth' });
  }

  /** Back up to the start of a topic picked from further down. */
  pick(index: number) {
    const bar = this.bar.current!;
    const { top } = bar.nextElementSibling!.getBoundingClientRect();
    const by = top - bar.offsetHeight - 96;

    this.shown = index;
    if (by < 0) scrollBy({ top: by, behavior: 'smooth' });
  }

  render() {
    const { bar, pick, section, shown, stuck } = this;

    return (
      <Section id="more">
        <div _head ref={section}>
          <h2>The basics, built right in.</h2>
        </div>
        <div _bar _stuck={stuck} ref={bar}>
          <Segments _tabs labels={LABELS} at={shown} pick={pick} />
        </div>
        <div>
          {LABELS.map((label, i) => (
            <div key={label} hidden={i != shown}>
              <View {...TOPICS[label]} />
            </div>
          ))}
        </div>
      </Section>
    );
  }
}

style(Basics, ($) => ({
  _head: { marginBottom: 16, textAlign: 'center', scrollMarginTop: 120 },
  _h2: { fontSize: '1.5rem', $md: { fontSize: '1.875rem' } },
  _bar: {
    position: 'sticky',
    top: 56,
    zIndex: 20,
    margin: [0, -24, 40],
    padding: [12, 24]
  },
  _stuck: { background: $.paper },
  _tabs: { margin: [0, 'auto'] }
}));

function View({ about, example, source, title }: Topic) {
  return (
    <>
      <div _head>
        <h3>{title}</h3>
        <p _lead>{about}</p>
      </div>
      <div _source>
        <Snippet of={source} />
        {example && <Open example={example} />}
      </div>
    </>
  );
}

style(View, {
  _head: {
    maxWidth: 672,
    margin: [0, 'auto', 40],
    textAlign: 'center',
    _lead: { textWrap: 'balance' }
  },
  _h3: {
    face: '1.5rem',
    marginBottom: 16,
    textWrap: 'balance',
    $md: { fontSize: '1.875rem' }
  },
  _source: { maxWidth: 768, margin: [0, 'auto'] }
});
