import { Point, Points, Section } from './section';
import { style } from './style';

/** What a React developer asks first. */
export function Classic() {
  return (
    <Section id="classes" shaded>
      <div _head>
        <h2>Classes are due for a comeback.</h2>
        <p _lead>
          React moved on to hooks in 2019, and you may never have written a
          class component. Away went <code>setState</code>, binding and
          lifecycle methods. So did the good part: one place for what a
          component knows and does. Here it is back, without the rest.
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
