import { Routed } from '../home/routed';
import { Snippet } from '../home/snippet';
import app from '../home/snippets/url/app.tsx?snippet';
import menu from '../home/snippets/url/menu.tsx?snippet';
import read from '../home/snippets/url/read.tsx?snippet';
import { Feature, Landing, Running, Ways } from '../landing';
import { Panel } from '../results';
import { Vertical } from '../vertical';

export default class Url extends Vertical {
  site = 'Expressive URL';
  pages = ['getting-started', 'menus', 'loading', 'testing', 'examples'];

  Index() {
    return (
      <Landing
        name="URL"
        of="@expressive/url"
        kicker="Routes as components"
        title={
          <>
            Declare the routes.
            <br />
            The menu follows.
          </>
        }
        about="Nest routes as the address does. The same tree decides what shows, what frames it and what the menu lists, in React, Preact or without either."
        glow="oklch(0.65 0.16 200)"
        install="npm install @expressive/url @expressive/mvc @expressive/react"
        examples="/url/examples/overview"
        demo={
          <>
            <Snippet of={app} />
            <Panel>
              <Routed />
            </Panel>
          </>
        }>
        <Feature
          shaded
          title="Your markup, its links."
          about="NavLinks is a class. Replace how it draws a page, a group or a list, and it still decides what belongs there and what is active."
          to="/url/menus"
          more="About links">
          <Snippet of={menu} />
        </Feature>
        <Feature
          flip
          title="The address is state."
          about="A page reads its params and query as plain values, and setting one navigates."
          to="/url/getting-started#read-the-route"
          more="About reading the route">
          <Snippet of={read} />
        </Feature>
        <Feature
          shaded
          title="No blank page between."
          about="The page you are on stays until the next one is ready, and a slow answer to an earlier click is dropped."
          to="/url/loading#while-a-page-loads"
          more="About loading">
          <Running of="router/transitions" />
        </Feature>
        <Ways
          title="Where to go."
          of={[
            {
              to: '/url/getting-started',
              label: 'Getting started',
              about: 'Declare routes, and read where you are'
            },
            {
              to: '/url/menus',
              label: 'Links and menus',
              about: 'The menu made from your routes, in your markup'
            },
            {
              to: '/url/loading',
              label: 'Guards and loading',
              about: 'Who may enter, and what shows meanwhile'
            },
            {
              to: '/url/examples/overview',
              label: 'Examples',
              about: 'Guards, params, transitions and a wizard, running'
            },
            {
              to: '/web/pages',
              label: 'Pages from files',
              about: 'The same router, with its routes made from a folder'
            }
          ]}
        />
      </Landing>
    );
  }
}
