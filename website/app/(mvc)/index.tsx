import { Background } from '../home/background';
import { Basics } from '../home/basics';
import { Begin } from '../home/begin';
import { Benefits } from '../home/benefits';
import { Aside, Comparison } from '../home/comparison';
import { Complicated } from '../home/complicated';
import { Context } from '../home/context';
import { Counter } from '../home/counter';
import { Footer } from '../home/footer';
import { Hero, Start } from '../home/hero';
import '../home/home.css';
import { Open } from '../home/open';
import { Product } from '../home/product';
import expressive from '../home/snippets/compare/expressive.tsx?snippet';
import hooks from '../home/snippets/compare/hooks.tsx?snippet';
import jotai from '../home/snippets/compare/jotai.tsx?snippet';
import mobx from '../home/snippets/compare/mobx.tsx?snippet';
import redux from '../home/snippets/compare/redux.tsx?snippet';
import xstate from '../home/snippets/compare/xstate.tsx?snippet';
import zustand from '../home/snippets/compare/zustand.tsx?snippet';
import { Vibe } from '../home/vibe';
import { Viewed } from '../home/viewed';
import { Vertical } from '../vertical';

const size = __SIZES__?.['react: typical app'];
const version = __VERSIONS__['@expressive/react'];

const INSTALL = 'npm install @expressive/mvc @expressive/react';
const TITLE = 'Expressive MVC - Class-based state for React';
const ABOUT =
  'Cleaner React state with smaller components and fewer lines per feature';

const CARD = 'https://expressive.dev/brand/og.png';

const HOOKS = [
  'useState useEffect useMemo useCallback useRef useContext useReducer useLayoutEffect useId useTransition',
  'useSWR useQuery useMutation useInfiniteQuery useForm useFieldArray useController useStore useSelector useDispatch',
  'useDeferredValue useSyncExternalStore useImperativeHandle useOptimistic useActionState useFormStatus useMediaQuery useDebounce useVirtualizer useLocalStorage'
];

const SOURCES = {
  FooBarBaz: expressive,
  Hooks: hooks,
  Zustand: zustand,
  Jotai: jotai,
  Redux: redux,
  XState: xstate,
  MobX: mobx
};

export default class Mvc extends Vertical {
  site = 'Expressive MVC';
  pages = [
    'introduction',
    'getting-started',
    'why-classes',
    'migrating-from-hooks',
    'comparisons',
    'playground',
    'guides',
    'api'
  ];

  Index() {
    return (
      <>
        <title>{TITLE}</title>
        <meta name="description" content={ABOUT} />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={ABOUT} />
        <meta property="og:image" content={CARD} />
        <meta name="twitter:card" content="summary_large_image" />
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
            install={INSTALL}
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
          <Complicated title="React has gotten complicated" of={HOOKS}>
            Hooks accumulate with features. Their logic stays tied to React.
            Wiring them makes components larger, tightly coupled, and difficult
            to trace.
          </Complicated>
          <Product
            kicker="What Expressive adds"
            title={
              <>
                React renders your app.
                <br />
                MVC keeps it organized.
              </>
            }>
            Expressive MVC is a model layer for your app. It gives data, async
            and side effects a home away from display logic. Components stay
            simple and behavior easy to read, write and debug.
          </Product>
          <Comparison
            kicker="For local state"
            title="The same logic."
            ending="Half the noise."
            about="Say you want a widget that owns a few values and re-renders when they change. Every example has the same state and behavior - in Expressive, the widget is the class."
            of={SOURCES}>
            <Open example="essentials/counter" />
            <Aside>
              With MVC, destructuring <em>is</em> your dependency list. Just read
              a field to subscribe to it. No setters, dependency arrays, or
              memoized callbacks.
            </Aside>
          </Comparison>
          <Vibe />
          <Context />
          <Viewed />
          <Basics />
          <Benefits />
          <Begin
            title="Move just one feature out of hooks."
            about="Start with one, leave the rest. See how it feels."
            install={INSTALL}
            ask="Ask your agent if MVC is right for you.">
            The agent skill gives your coding agent the full API and best
            practices.
          </Begin>
        </main>
        <Footer />
      </>
    );
  }
}
