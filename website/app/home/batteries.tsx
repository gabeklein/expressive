import { Point, Points, Section } from './section';
import { style } from './style';

export function Batteries() {
  return (
    <Section id="batteries" shaded>
      <div _head>
        <h2>Batteries included.</h2>
        <p _lead>
          The parts most apps end up needing, made to work together. Pages and
          server calls come with the first install. Add the others when you get
          to them.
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
          Every method is a step. When one fails, what the others did is undone,
          newest first.
        </Point>
        <Point title="Tools" delay={150}>
          Hot reload that keeps state, typed <code>.env</code>, and an inspector
          your agent can query instead of taking screenshots.
        </Point>
      </Points>
      <p _foot _lead>
        Logins are yours to choose. Cookies, guards and per-row rules are there
        to build one on.
      </p>
    </Section>
  );
}

style(Batteries, {
  _head: { maxWidth: 672, marginBottom: 64 },
  _h2: { marginBottom: 16 },
  _foot: { maxWidth: 672, margin: [64, 'auto', 0], textAlign: 'center' }
});
