import { Basics } from '../home/basics';
import { Begin } from '../home/begin';
import { Benefits } from '../home/benefits';
import { Classic } from '../home/classic';
import { Aside, Comparison } from '../home/comparison';
import { Open } from '../home/open';
import { Snippet } from '../home/snippet';
import classic from '../home/snippets/compare/classic.tsx?snippet';
import expressive from '../home/snippets/compare/expressive.tsx?snippet';
import hooks from '../home/snippets/compare/hooks.tsx?snippet';
import jotai from '../home/snippets/compare/jotai.tsx?snippet';
import mobx from '../home/snippets/compare/mobx.tsx?snippet';
import redux from '../home/snippets/compare/redux.tsx?snippet';
import xstate from '../home/snippets/compare/xstate.tsx?snippet';
import zustand from '../home/snippets/compare/zustand.tsx?snippet';
import search from '../home/snippets/compare/search.tsx?snippet';
import { Landing, Ways } from '../landing';
import { SearchResult } from '../results';
import { Vertical } from '../vertical';

const INSTALL = 'npm install @expressive/mvc @expressive/react';

const SOURCES = {
  FooBarBaz: expressive,
  Hooks: hooks,
  'React class': classic,
  Zustand: zustand,
  Jotai: jotai,
  Redux: redux,
  XState: xstate,
  MobX: mobx
};

export default class React extends Vertical {
  site = 'Expressive for React';
  pages = [
    'getting-started',
    'comparisons',
    'styling',
    'server',
    'concurrent',
    'migrating-from-hooks'
  ];

  Index() {
    return (
      <Landing
        name="React"
        of="@expressive/react"
        kicker="The class component, reimagined"
        title={
          <>
            Keep React.
            <br />
            Lose the wiring.
          </>
        }
        about="Move state, async and effects out of hooks and into a class, one feature at a time. Components go back to showing things."
        glow="oklch(0.68 0.13 220)"
        install={INSTALL}
        demo={
          <>
            <Snippet of={search} />
            <SearchResult />
          </>
        }>
        <Classic />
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
        <Basics />
        <Benefits />
        <Ways
          title="Where to go."
          of={[
            {
              to: '/react/getting-started',
              label: 'Getting started',
              about: 'Install it, and put a class in your app'
            },
            {
              to: '/react/migrating-from-hooks',
              label: 'Migrating from hooks',
              about: 'One component at a time, side by side'
            },
            {
              to: '/react/comparisons',
              label: 'Comparisons',
              about: 'Beside other state libraries, feature by feature'
            },
            {
              to: '/react/styling',
              label: 'Styling',
              about: 'Rules beside the component, on React’s own renderer'
            },
            {
              to: '/mvc',
              label: 'The classes themselves',
              about: 'Models, components and context, in full'
            }
          ]}
        />
        <Begin
          title="Move just one feature out of hooks."
          about="Start with one, leave the rest. See how it feels."
          install={INSTALL}
          start="/react/getting-started"
          docs=""
          ask="Ask your agent if MVC is right for you.">
          The agent skill gives your coding agent the full API and best
          practices.
        </Begin>
      </Landing>
    );
  }
}
