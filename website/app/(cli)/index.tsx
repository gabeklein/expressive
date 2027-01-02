import { Snippet } from '../home/snippet';
import greet from '../home/snippets/cli/greet.ts?snippet';
import help from '../home/snippets/cli/help.sh?snippet';
import shared from '../home/snippets/cli/shared.ts?snippet';
import start from '../home/snippets/cli/start.sh?snippet';
import { Feature, Landing, Ways } from '../landing';
import { Vertical } from '../vertical';
import { Grows } from './grows';

export default class Cli extends Vertical {
  site = 'Expressive CLI';
  pages = ['getting-started', 'commands', 'subcommands', 'sharing'];

  Index() {
    return (
      <Landing
        name="CLI"
        of="@expressive/cli"
        kicker="One command"
        title={
          <>
            Add a package.
            <br />
            The command grows.
          </>
        }
        about="expressive runs the app, keeps the keys and checks the database. Each package brings its own part, and there is nothing to register."
        glow="oklch(0.68 0.16 145)"
        install="npm install @expressive/web @expressive/mvc"
        demo={<Grows />}>
        <Feature
          shaded
          title="Turnkey, then yours."
          about="One install has the dev server, the build and typed keys. There is no config file to begin with, and a place for one when you want it."
          to="/cli/getting-started"
          more="About the command">
          <Snippet of={start} />
        </Feature>
        <Feature
          flip
          title="Write your own."
          about="A command is a class. Its fields are the arguments and options, typed by what you say of them, and run is what it does."
          to="/cli/commands"
          more="About commands">
          <Snippet of={greet} />
        </Feature>
        <Feature
          shaded
          title="The help writes itself."
          about="Usage, defaults and mistakes are all read from the same fields, so the help says what the command takes."
          to="/cli/commands#help-and-mistakes"
          more="About help">
          <Snippet of={help} />
        </Feature>
        <Feature
          flip
          title="Grow one of your own."
          about="Packages that ship the same command find each other once installed. It is how expressive does it."
          to="/cli/sharing"
          more="About sharing a command">
          <Snippet of={shared} />
        </Feature>
        <Ways
          title="Where to go."
          of={[
            {
              to: '/cli/getting-started',
              label: 'The expressive command',
              about: 'What each package adds to it'
            },
            {
              to: '/cli/commands',
              label: 'Write a command',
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
            }
          ]}
        />
      </Landing>
    );
  }
}
