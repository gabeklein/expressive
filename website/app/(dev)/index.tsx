import { Snippet } from '../home/snippet';
import edit from '../home/snippets/dev/edit.sh?snippet';
import files from '../home/snippets/dev/files.sh?snippet';
import gate from '../home/snippets/dev/gate.ts?snippet';
import show from '../home/snippets/dev/show.ts?snippet';
import watch from '../home/snippets/dev/watch.ts?snippet';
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
        kicker="A server on its own"
        title={
          <>
            Edit the server.
            <br />
            Keep what it knows.
          </>
        }
        about="An API from a folder of files, with hot reload for the backend. Save, and the next request runs the new code on the state that was already there."
        glow="oklch(0.7 0.15 55)"
        install="npm install @expressive/dev @expressive/mvc"
        demo={<Snippet of={show} />}>
        <Feature
          shaded
          title="Save. It's still there."
          about="Models keep their state and take the new methods. Connections stay open, timers aren't doubled, and a mistake in one file stops only the routes which use it. There is nothing to set up."
          to="/dev/hot-reload"
          more="What a save keeps">
          <Snippet of={edit} />
        </Feature>
        <Feature
          flip
          title="A file is a route."
          about="Parentheses make a file a route, and brackets make a param. What a function returns is the reply. Any other file is plain code, and is never served."
          to="/dev/routes"
          more="About routes">
          <Snippet of={files} />
        </Feature>
        <Feature
          shaded
          title="One gate per folder."
          about="It runs before everything below it, including paths that don't exist. Throw to refuse."
          to="/dev/gates"
          more="About gates">
          <Snippet of={gate} />
        </Feature>
        <Feature
          flip
          title="Clients follow along."
          about="A stream can watch a Model, and sends each change as it happens. The routes which make the changes don't have to announce them."
          to="/dev/state#push-changes"
          more="About shared state">
          <Snippet of={watch} />
        </Feature>
        <Ways
          shaded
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
              about: 'Node, Bun, serverless, or a server of yours'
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
