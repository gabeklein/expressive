import { Play } from '../home/play';
import { Snippet } from '../home/snippet';
import consume from '../home/snippets/dev/consume.ts?snippet';
import edit from '../home/snippets/dev/edit.play?play';
import files from '../home/snippets/dev/files.sh?snippet';
import gate from '../home/snippets/dev/gate.ts?snippet';
import page from '../home/snippets/dev/page.tsx?snippet';
import publish from '../home/snippets/dev/publish.play?play';
import serve from '../home/snippets/dev/serve.play?play';
import { Feature, Landing, Ways } from '../landing';
import { Vertical } from '../vertical';

export default class Dev extends Vertical {
  site = 'Expressive Dev';
  pages = [
    'getting-started',
    'routes',
    'gates',
    'state',
    'hot-reload',
    'deploying'
  ];

  Index() {
    return (
      <Landing
        name="Dev"
        of="@expressive/dev"
        kicker="A server builder"
        title={
          <>
            Write functions.
            <br />
            Ship a service.
          </>
        }
        about="A folder of files becomes a REST API. Run it as a server, or build it into a module to publish. As you write it, a save changes the running server and keeps its state."
        glow="oklch(0.7 0.15 55)"
        install="npm install @expressive/dev @expressive/mvc"
        demo={<Play of={serve} />}>
        <Feature
          shaded
          title="A file is a route."
          about="Parentheses make a file a route, and brackets make a param. What a function returns is the reply. Any other file is plain code, and is never served."
          to="/dev/routes"
          more="About routes">
          <Snippet of={files} />
        </Feature>
        <Feature
          flip
          title="Publish it as a package."
          about="One setting builds the service into a single module with its dependencies inside. Install it in another project and call it, with no port to open, or give it to a host that runs fetch handlers."
          to="/dev/deploying#publish-it"
          more="How to publish one">
          <Play of={publish} />
          <div style={{ marginTop: '12px' }}>
            <Snippet of={consume} />
          </div>
        </Feature>
        <Feature
          shaded
          title="Save. It's still counting."
          about="Hot reload works on the server too. The next request runs the new code, and the count carries on where it was. There is nothing to set up."
          to="/dev/hot-reload"
          more="What a save keeps">
          <Play of={edit} />
        </Feature>
        <Feature
          flip
          title="One gate per folder."
          about="It runs before everything below it, including paths that don't exist. Throw to refuse."
          to="/dev/gates"
          more="About gates">
          <Snippet of={gate} />
        </Feature>
        <Feature
          shaded
          title="Want an app on top?"
          about="Expressive Web is built on this package and takes the same api folder. Its pages import functions from there and call them, types included, with no endpoint to write."
          to="/web"
          more="See Expressive Web">
          <Snippet of={page} />
        </Feature>
        <Ways
          title="Where to go."
          of={[
            {
              to: '/dev/getting-started',
              label: 'Getting started',
              about: 'From an empty folder to a built server'
            },
            {
              to: '/dev/hot-reload',
              label: 'Hot reload',
              about: 'What a save keeps, and what starts over'
            },
            {
              to: '/dev/state',
              label: 'Shared state',
              about: 'Live updates, tests, and more than one server'
            },
            {
              to: '/dev/deploying',
              label: 'Deploying',
              about: 'A server, a package, or a host that calls fetch'
            },
            {
              to: '/orm',
              label: 'A database',
              about: 'Tables as classes, and rows kept through an edit'
            },
            {
              to: '/web',
              label: 'Pages too',
              about: 'The same api folder, called from an app'
            }
          ]}
        />
      </Landing>
    );
  }
}
