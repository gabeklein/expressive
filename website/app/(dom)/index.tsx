import { Snippet } from '../home/snippet';
import main from '../home/snippets/dom/main.tsx?snippet';
import source from '../home/snippets/dom/plan.tsx?snippet';
import receipt from '../home/snippets/dom/receipt.tsx?snippet';
import { Feature, Landing, Running, Ways } from '../landing';
import { CounterResult, Panel } from '../results';
import { Vertical } from '../vertical';
import { Plans } from './plan';

export default class Dom extends Vertical {
  site = 'Expressive DOM';
  pages = [
    'getting-started',
    'styling',
    'themes',
    'coming-from-react',
    'email'
  ];

  Plan = Plans;

  Index() {
    return (
      <Landing
        name="DOM"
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
        demo={
          <>
            <Snippet of={main} />
            <CounterResult />
          </>
        }>
        <Feature
          shaded
          title="Styles belong to a component."
          about="An attribute such as _on turns a rule on. Nothing leaks out, and there are no class names to invent. This one runs below the component and its rules."
          to="/dom/styling"
          more="About styling">
          <Snippet of={source} />
          <Panel>
            <Plans />
          </Panel>
        </Feature>
        <Feature
          flip
          title="The same JSX, in an inbox."
          about="Rendered to tables with its styles inline, and to plain text. What cannot work in an email fails and names the element."
          to="/dom/email"
          more="About email">
          <Snippet of={receipt} />
        </Feature>
        <Feature
          shaded
          title="Loading and errors, built in."
          about="Every Component can show a fallback while it loads, and catch what fails inside it. There is no wrapper to put around it."
          to="/mvc/examples/component/suspense"
          more="The example, in the MVC docs">
          <Running of="component/suspense" />
        </Feature>
        <Ways
          title="Where to go."
          of={[
            {
              to: '/dom/getting-started',
              label: 'Getting started',
              about: 'Render a component without React'
            },
            {
              to: '/dom/styling',
              label: 'Styling',
              about:
                'Rules, hover and screen sizes, and a vocabulary of your own'
            },
            {
              to: '/dom/coming-from-react',
              label: 'Coming from React',
              about: 'What carries over, and what does not'
            },
            {
              to: '/dom/email',
              label: 'Email',
              about: 'The same JSX and styles, made safe for an inbox'
            },
            {
              to: '/mvc/examples/component/props',
              label: 'Component examples',
              about: 'Props, subcomponents, lifecycle and more, in the MVC docs'
            }
          ]}
        />
      </Landing>
    );
  }
}
