import { Point, Points, Section } from './section';
import { style } from './style';

/** What a React developer asks first. */
export function Classic() {
  return (
    <Section id="classes" shaded>
      <div _head>
        <h2>Yes, class components.</h2>
        <p _lead>
          React had the right idea: one place for what a component knows and
          does. What wore it out was everything around it. Here is that class
          again, without those parts.
        </p>
      </div>
      <Points>
        <Point title="Fields, not setState">
          State is a field. Assign it, and only what read it updates.
        </Point>
        <Point title="Nothing to bind" delay={50}>
          Every method keeps its <code>this</code>, so pass it as a handler or
          destructure it.
        </Point>
        <Point title="No lifecycle to juggle" delay={100}>
          Set up in one method and return the cleanup. An effect follows what it
          reads, with no props to compare.
        </Point>
        <Point title="Shared without wrappers" delay={150}>
          Extend a class to reuse it. Any component below, a function included,
          can ask for it by name.
        </Point>
      </Points>
    </Section>
  );
}

style(Classic, {
  _head: { maxWidth: 672, marginBottom: 48 },
  _h2: { marginBottom: 16 }
});
