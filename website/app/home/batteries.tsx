import { Point, Points, Section } from './section';
import { style } from './style';

export function Batteries() {
  return (
    <Section id="batteries" shaded>
      <div _head>
        <h2>Batteries included.</h2>
        <p _lead>
          Pages, server calls and styles come with the first install. Add data,
          components and the rest as you need them.
        </p>
      </div>
      <Points>
        <Point title="Pages">
          A file is a route. It can load, guard, fail and move to the next page
          without flashing, and be prerendered to HTML.
        </Point>
        <Point title="Server calls" delay={50}>
          Import a function from <code>api/</code> and call it. Types and errors
          come back intact, and its code stays out of the browser.
        </Point>
        <Point title="Data" delay={100}>
          Tables are classes, with relations, queries and rules for who may see
          a row. SQLite to start, Postgres when you need it.
        </Point>
        <Point title="Styles" delay={150}>
          Written beside the component they belong to, typed and scoped to it.
          There are no class names to invent.
        </Point>
        <Point title="Components">
          Buttons, dialogs, dates, tables and forms, ready to use or to extend
          as your own.
        </Point>
        <Point title="Content and email" delay={50}>
          MDX pages with a sidebar and search. Emails from the same JSX and
          styles as the rest of the app.
        </Point>
        <Point title="Jobs" delay={100}>
          Every method is a step. When one fails, fields go back to what they
          were and the undo you gave each step runs, newest first.
        </Point>
        <Point title="Tools" delay={150}>
          Hot reload that keeps state, typed <code>.env</code>, and an inspector
          your agent can query instead of taking screenshots.
        </Point>
      </Points>
      <p _foot _lead>
        Bring your own login. Cookies, gates and per-row rules are there to build
        it on.
      </p>
      <nav>
        <a href="https://github.com/gabeklein/expressive#a-whole-app">
          What an app looks like →
        </a>
        <a href="https://github.com/gabeklein/expressive#packages">
          Every package →
        </a>
      </nav>
    </Section>
  );
}

style(Batteries, ($) => ({
  _head: { maxWidth: 672, marginBottom: 48 },
  _h2: { marginBottom: 16 },
  _foot: { maxWidth: 672, margin: [48, 'auto', 0], textAlign: 'center' },
  _nav: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: [8, 32],
    marginTop: 24,
    fontSize: '0.875rem',
    fontWeight: 500,
    color: $.soft
  },
  _a: { ':hover': { color: $.ink } }
}));
