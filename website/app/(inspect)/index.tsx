import { Snippet } from '../home/snippet';
import test from '../home/snippets/inspect/test.ts?snippet';
import { Feature, Landing, Ways } from '../landing';
import { Vertical } from '../vertical';
import { Debugging } from './debugging';
import { Exchange } from './exchange';

export default class Inspect extends Vertical {
  site = 'Expressive Inspect';
  pages = ['getting-started', 'commands', 'tests', 'servers'];

  Index() {
    return (
      <Landing
        name="Inspect"
        of="@expressive/inspect"
        kicker="For your app on localhost"
        title={
          <>
            Your agent sees
            <br />
            the app you see.
          </>
        }
        about="Run your dev server and say what looks wrong. Your agent reads the page’s state straight from memory, tries things as you would, and fixes it while it runs. Builds leave it out."
        glow="oklch(0.7 0.15 75)"
        install="npm install --save-dev @expressive/inspect"
        demo={<Debugging />}>
        <Feature
          shaded
          title="Nothing to drive, nothing to look at."
          about="No script to write, no second browser to start, no screenshot to read. The agent asks the page that is already open, and the answer is a line of text."
          to="/inspect/getting-started"
          more="Set it up">
          <Exchange
            framed
            ask="Why is Send greyed out?"
            ran={[['get Composer', 'draft "Hi", sending true']]}
            say="The last message never finished sending, so the form is still waiting on it. Your draft is fine."
          />
        </Feature>
        <Feature
          flip
          title="It knows what you just did."
          about="The page keeps its changes in order. Click through the bug yourself, say it looks wrong, and the agent reads back how you got there."
          to="/inspect/commands#follow-along"
          more="About following along">
          <Exchange
            framed
            ask="It did it again, just now."
            ran={[['journal.frames', 'filter, page, rows']]}
            say="You changed the filter on page 4, and the new list has only two pages. The filter should take you back to the first."
          />
        </Feature>
        <Feature
          shaded
          title="Even on your phone."
          about="Open your dev server on a phone through a tunnel and its page answers too, with no cable and no remote debugger. Reproduce it by hand, and let the agent watch."
          to="/inspect/getting-started#on-a-phone"
          more="About phones">
          <Exchange
            framed
            ask="The menu won't close on my phone."
            ran={[
              ['GET /__inspect', 'this computer, and your phone'],
              ['get Menu.open', 'true'],
              ['act Menu.close()', 'open false']
            ]}
            say="It closes when I call it, so the tap never arrives. Tap it once more and I'll watch."
          />
        </Feature>
        <Feature
          flip
          title="Tests can ask as well."
          about="Click through the page as a user would, then check the state behind it, from Playwright or any driver."
          to="/inspect/tests"
          more="About tests">
          <Snippet of={test} />
        </Feature>
        <Ways
          title="Where to go."
          of={[
            {
              to: '/inspect/getting-started',
              label: 'Getting started',
              about: 'One plugin, then ask your agent'
            },
            {
              to: '/inspect/commands',
              label: 'What it can ask',
              about: 'The commands an agent uses, and you can too'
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
