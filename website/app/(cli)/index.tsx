import { Comparison } from '../home/comparison';
import { Snippet } from '../home/snippet';
import commander from '../home/snippets/cli/commander.ts?snippet';
import greet from '../home/snippets/cli/greet.ts?snippet';
import resize from '../home/snippets/cli/resize.ts?snippet';
import shared from '../home/snippets/cli/shared.ts?snippet';
import shop from '../home/snippets/cli/shop.ts?snippet';
import test from '../home/snippets/cli/test.ts?snippet';
import { Feature, Landing, Ways } from '../landing';
import { Vertical } from '../vertical';
import { Tries } from './tries';

export default class Cli extends Vertical {
  site = 'Expressive CLI';
  pages = ['getting-started', 'subcommands', 'sharing', 'expressive'];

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
            <Tries />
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
          title="One command, or many."
          about="A field can be a command too. Options work at any place after their owner, and a heavy one loads only when it is called."
          to="/cli/subcommands"
          more="About subcommands">
          <Snippet of={shop} />
        </Feature>
        <Feature
          shaded
          title="Tested without a process."
          about="Call it with a list of words and check the exit code. There is nothing to spawn and no output to capture."
          to="/cli/getting-started#test-one"
          more="About tests">
          <Snippet of={test} />
        </Feature>
        <Feature
          flip
          title="Shipped in pieces."
          about="Packages that give the same command find each other once installed. The expressive command is made this way."
          to="/cli/sharing"
          more="About sharing a command">
          <Snippet of={shared} />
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
              to: '/cli/sharing',
              label: 'Share a command',
              about: 'One name across several packages'
            },
            {
              to: '/cli/expressive',
              label: 'The expressive command',
              about: 'What the packages here add to theirs'
            }
          ]}
        />
      </Landing>
    );
  }
}
