import { Point, Points, Section } from './section';
import { style } from './style';

export function Benefits() {
  return (
    <Section id="benefits" shaded>
      <div _head>
        <h2>A layer, not a leap.</h2>
        <p _lead>
          Start with the feature already hurting and leave the rest alone. MVC
          works with the React app and tools you already have.
        </p>
      </div>
      <Points>
        <Point title="Incremental adoption">
          No big-bang rewrite. Adopt it one feature at a time and leave simple
          useState calls alone. A tool for complexity, not a replacement.
        </Point>
        <Point title="Keep what works" delay={50}>
          MVC doesn't need to replace every hook or specialist library. Keep the
          tools that still earn their place.
        </Point>
        <Point title="Portable state" delay={100}>
          Headless Model classes don't depend on a component tree. Move them,
          test them, or use the framework-agnostic core.
        </Point>
        <Point title="No build-time magic" delay={150}>
          MVC adds no compiler, code generation, or custom syntax. What you
          write is what runs.
        </Point>
      </Points>
    </Section>
  );
}

style(Benefits, {
  _head: { maxWidth: 672, marginBottom: 64 },
  _h2: { marginBottom: 16 }
});
