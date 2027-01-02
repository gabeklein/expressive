import { Snippet } from '../home/snippet';
import act from '../home/snippets/inspect/act.sh?snippet';
import composer from '../home/snippets/inspect/composer.tsx?snippet';
import server from '../home/snippets/inspect/server.ts?snippet';
import test from '../home/snippets/inspect/test.ts?snippet';
import { Feature, Landing, Ways } from '../landing';
import { Vertical } from '../vertical';
import { Terminal } from './terminal';

export default class Inspect extends Vertical {
  site = 'Expressive Inspect';
  pages = ['getting-started', 'commands', 'tests', 'servers'];

  Index() {
    return (
      <Landing
        name="Inspect"
        of="@expressive/inspect"
        kicker="State, by name"
        title={
          <>
            Ask the page,
            <br />
            from a terminal.
          </>
        }
        about="Read what an open page holds, call its methods, and get back what changed. An agent can work on a running app without a screenshot or a selector."
        glow="oklch(0.7 0.15 75)"
        install="npm install --save-dev @expressive/inspect"
        demo={<Terminal />}>
        <Feature
          shaded
          title="The names are yours."
          about="A class and its fields are already an address. There is nothing to register, and no test ids to add to the markup."
          to="/inspect/getting-started#names"
          more="About names">
          <Snippet of={composer} />
        </Feature>
        <Feature
          flip
          title="Do it, and see what moved."
          about="act makes a call, waits for it to settle, and answers with each change in order. Say what to wait for, and a slow request is no guess."
          to="/inspect/commands#act"
          more="About acting">
          <Snippet of={act} />
        </Feature>
        <Feature
          shaded
          title="Tests ask the same way."
          about="Click through the page as a user would, then check the instance behind it, from Playwright or any driver."
          to="/inspect/tests"
          more="About tests">
          <Snippet of={test} />
        </Feature>
        <Feature
          flip
          title="Servers answer too."
          about="One handler gives your own server the same address, for callers on the same machine only."
          to="/inspect/servers"
          more="About servers">
          <Snippet of={server} />
        </Feature>
        <Ways
          title="Where to go."
          of={[
            {
              to: '/inspect/getting-started',
              label: 'Getting started',
              about: 'From nothing to the first answer'
            },
            {
              to: '/inspect/commands',
              label: 'Commands',
              about: 'Read, set, call and follow what changes'
            },
            {
              to: '/inspect/tests',
              label: 'Tests',
              about: 'In the same process, or through a browser'
            },
            {
              to: '/inspect/servers',
              label: 'Servers',
              about: 'Node, Bun and what runs without a page'
            }
          ]}
        />
      </Landing>
    );
  }
}
