import { Snippet } from '../home/snippet';
import main from '../home/snippets/jsx/main.tsx?snippet';
import source from '../home/snippets/jsx/plan.tsx?snippet';
import receipt from '../home/snippets/jsx/receipt.tsx?snippet';
import { Feature, Landing, Running, Ways } from '../landing';
import { CounterResult, Panel } from '../results';
import { Vertical } from '../vertical';
import { Plan } from './plan';

export default class Jsx extends Vertical {
  site = 'Expressive JSX';
  pages = ['getting-started', 'styling', 'email', 'playground'];

  Plan = Plan;

  Index() {
    return (
      <Landing
        name="JSX"
        of="@expressive/dom"
        kicker="Components without React"
        title={
          <>
            Render it, style it,
            <br />
            send it.
          </>
        }
        about="A small renderer for class components, styles written beside them as plain objects, and the same JSX for email."
        glow="oklch(0.6 0.2 330)"
        install="npm install @expressive/dom @expressive/mvc"
        playground
        demo={
          <>
            <Snippet of={main} />
            <CounterResult />
          </>
        }>
        <Feature
          shaded
          title="Styles belong to a component."
          about="An attribute such as _on turns a rule on. Nothing leaks out, and there are no class names to invent. This one runs below its markup and rules."
          to="/jsx/styling"
          more="About styling">
          <Snippet of={source} />
          <Panel>
            <Plan />
          </Panel>
        </Feature>
        <Feature
          flip
          title="The same component, in an inbox."
          about="Rendered to tables with its styles inline, and to plain text. What cannot work in an email fails and names the element."
          to="/jsx/email"
          more="About email">
          <Snippet of={receipt} />
        </Feature>
        <Feature
          shaded
          title="Loading and errors, built in."
          about="Every Component carries a boundary for both, so there is no wrapper to put around it."
          to="/jsx/playground"
          more="More to run">
          <Running of="component/suspense" />
        </Feature>
        <Ways
          title="Where to go."
          of={[
            {
              to: '/jsx/getting-started',
              label: 'Getting started',
              about: 'Render a component without React'
            },
            {
              to: '/jsx/styling',
              label: 'Styling',
              about:
                'Rules, hover and screen sizes, and a vocabulary of your own'
            },
            {
              to: '/jsx/email',
              label: 'Email',
              about: 'The same components, made safe for an inbox'
            },
            {
              to: '/jsx/playground',
              label: 'Playground',
              about: 'Props, subcomponents, lifecycle and more, running'
            }
          ]}
        />
      </Landing>
    );
  }
}
