import { Snippet } from '../home/snippet';
import cart from '../home/snippets/mvc/cart.ts?snippet';
import provide from '../home/snippets/mvc/provide.tsx?snippet';
import { Feature, Landing, Running, Ways } from '../landing';
import { CartResult } from '../results';
import { Vertical } from '../vertical';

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
    'steps',
    'api'
  ];

  Index() {
    return (
      <Landing
        name="MVC"
        of="@expressive/mvc"
        kicker="Models and components"
        title={
          <>
            State and behavior,
            <br />
            in one class.
          </>
        }
        about="Fields are the state and methods are the handlers. Whatever read a value updates when it changes, in the React app you already have or with nothing to render at all."
        install="npm install @expressive/mvc @expressive/react"
        playground
        demo={
          <>
            <Snippet of={cart} />
            <CartResult />
          </>
        }>
        <Feature
          shaded
          title="A component is a class."
          about="No hooks and no dependency lists. Assign a field, and what read it updates."
          to="/mvc/guides/components"
          more="About components">
          <Running of="essentials/counter" />
        </Feature>
        <Feature
          flip
          title="Found by what it is."
          about="A Component provides itself to everything below it. Ask for the class and you have the instance, with its type and without a provider to write."
          to="/mvc/guides/context"
          more="About context">
          <Snippet of={provide} />
        </Feature>
        <Feature
          shaded
          title="A process that takes itself back."
          about="With @expressive/steps every method is a step. If one fails, what the others did is undone, newest first. Decline this order to see it."
          to="/mvc/steps/getting-started"
          more="About steps">
          <Running of="steps/checkout" />
        </Feature>
        <Ways
          title="Pick a way in."
          of={[
            {
              to: '/mvc/getting-started',
              label: 'Getting started',
              about: 'Install it, and write a first class'
            },
            {
              to: '/mvc/why-classes',
              label: 'Why classes',
              about: 'What a class gives a component that hooks do not'
            },
            {
              to: '/mvc/migrating-from-hooks',
              label: 'Migrating from hooks',
              about: 'One component at a time, side by side'
            },
            {
              to: '/mvc/comparisons',
              label: 'Comparisons',
              about: 'Beside other state libraries, feature by feature'
            }
          ]}
        />
      </Landing>
    );
  }
}
