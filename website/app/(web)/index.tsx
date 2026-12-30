import { Snippet } from '../home/snippet';
import api from '../home/snippets/web/api.ts?snippet';
import guide from '../home/snippets/web/guide.tsx?snippet';
import post from '../home/snippets/web/post.tsx?snippet';
import { Feature, Landing, Running, Ways } from '../landing';
import { PostResult } from '../results';
import { Vertical } from '../vertical';

export default class Web extends Vertical {
  site = 'Expressive Web';
  pages = [
    'getting-started',
    'pages',
    'server-calls',
    'mdx',
    'router',
    'playground'
  ];

  Index() {
    return (
      <Landing
        name="Web"
        of="@expressive/web"
        kicker="The app around your classes"
        title={
          <>
            A whole web app,
            <br />
            from one install.
          </>
        }
        about="Pages from files, typed calls to the server, MDX and static prerendering, on classes you already know. This site is built with it."
        glow="oklch(0.6 0.17 245)"
        install="npm install @expressive/web @expressive/mvc"
        playground
        demo={
          <>
            <Snippet of={post} />
            <PostResult />
          </>
        }>
        <Feature
          shaded
          title="Routes are classes."
          about="Layouts, guards, loading and errors are methods and fields of one class. The name of the file is the address, and a param is a field."
          to="/web/pages"
          more="About pages">
          <Running of="router/overview" />
        </Feature>
        <Feature
          flip
          title="The server is an import."
          about="Call a function in api/ as you would any other. Its types and errors come with it, and its code stays out of the browser."
          to="/web/server-calls"
          more="About server calls">
          <Snippet of={api} />
        </Feature>
        <Feature
          shaded
          title="Articles and live components."
          about="A section of MDX is a route like the rest, with a sidebar, search and contents. Each piece is a method to replace."
          to="/web/mdx"
          more="About MDX">
          <Snippet of={guide} />
        </Feature>
        <Ways
          title="Where to go."
          of={[
            {
              to: '/web/getting-started',
              label: 'Getting started',
              about: 'A page and a server call, running'
            },
            {
              to: '/web/server-calls',
              label: 'Server calls',
              about: 'Call the server as a function, with its types'
            },
            {
              to: '/web/router',
              label: 'Router',
              about: 'The same router on its own, in the React app you have'
            },
            {
              to: '/web/playground',
              label: 'Playground',
              about: 'Guards, params, transitions and a wizard, running'
            }
          ]}
        />
      </Landing>
    );
  }
}
