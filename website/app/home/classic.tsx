import { Point, Points, Section } from './section';
import { style } from './style';

/** What a React developer asks first. */
export function Classic() {
  return (
    <Section id="classes" shaded>
      <div _head>
        <h2>Classes are due for a comeback.</h2>
        <p _lead>
          We all remember why they fell out of favor: <code>setState</code>,
          binding, a lifecycle method for everything. The class itself was never
          the problem. It gives what a component knows and does one place to
          live, and here it is with only that.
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
