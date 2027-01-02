import { Comparison } from '../home/comparison';
import { Play } from '../home/play';
import { Snippet } from '../home/snippet';
import commander from '../home/snippets/cli/commander.ts?snippet';
import greeted from '../home/snippets/cli/greet.play?play';
import greet from '../home/snippets/cli/greet.ts?snippet';
import resize from '../home/snippets/cli/resize.ts?snippet';
import help from '../home/snippets/cli/help.play?play';
import lazy from '../home/snippets/cli/lazy.ts?snippet';
import shop from '../home/snippets/cli/shop.ts?snippet';
import test from '../home/snippets/cli/test.ts?snippet';
import { Feature, Landing, Ways } from '../landing';
import { Vertical } from '../vertical';

export default class Cli extends Vertical {
  site = 'Expressive CLI';
  pages = ['getting-started', 'subcommands', 'expressive', 'sharing'];

  Index() {
    return (
      <Landing
        name="CLI"
        of="@expressive/cli"
        kicker="Commands of your own"
        title={
          <>
            Write a class.
            <br />
            Get a command.
          </>
        }
        about="Fields are the arguments and options, and run is what it does. Types, checks and help all come from the class."
        glow="oklch(0.68 0.16 145)"
        install="npm install @expressive/cli @expressive/mvc"
        demo={
          <>
            <Snippet of={greet} />
            <div style={{ marginTop: '12px' }}>
              <Play of={greeted} />
            </div>
          </>
        }>
        <Comparison
          shaded
          kicker="Beside Commander"
          title="The same command."
          ending="Less to wire."
          about="Both take a list of files that must exist and a width that must be a positive number, and both explain what is wrong when it isn't."
          of={{ Resize: resize, Commander: commander }}
        />
        <Feature
          flip
          title="Help writes itself."
          about="Names, defaults and descriptions are read from the same fields, so the help always says what the command takes."
          to="/cli/getting-started#help-and-mistakes"
          more="About help">
          <Play of={help} />
        </Feature>
        <Feature
          shaded
          title="One command, or many."
          about="A field can be a command too, with arguments and help of its own. Options work anywhere after the command they belong to."
          to="/cli/subcommands"
          more="About subcommands">
          <Snippet of={shop} />
        </Feature>
        <Feature
          flip
          title="Test without a process."
          about="Call it with a list of words and check the exit code. There is nothing to spawn and no output to capture."
          to="/cli/getting-started#test-one"
          more="About tests">
          <Snippet of={test} />
        </Feature>
        <Feature
          shaded
          title="Ship many, load one."
          about="Give each command a file of its own, and it is read only when someone runs it. A heavy one costs the others nothing, and help lists them all without loading any."
          to="/cli/subcommands#load-when-called"
          more="About lazy commands">
          <Snippet of={lazy} />
        </Feature>
        <Ways
          title="Where to go."
          of={[
            {
              to: '/cli/getting-started',
              label: 'Getting started',
              about: 'Arguments, options, help and tests'
            },
            {
              to: '/cli/subcommands',
              label: 'Subcommands',
              about: 'Groups, and options in common'
            },
            {
              to: '/cli/expressive',
              label: 'The expressive command',
              about: 'What the packages here add to theirs'
            },
            {
              to: '/cli/sharing',
              label: 'Share a command',
              about: 'One name across several packages'
            }
          ]}
        />
      </Landing>
    );
  }
}
