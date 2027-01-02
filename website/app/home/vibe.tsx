import { Component, ref } from '@expressive/mvc';

import { Point, Points, Section } from './section';
import { style } from './style';

export function Vibe() {
  return (
    <Section id="vibe" shaded>
      <div _head>
        <h2>
          <Rainbow>Vibe code</Rainbow> you can keep.
        </h2>
        <p _lead>
          Clear conventions mean a good feature looks the same, whether written
          by you, your team, or an agent. Generated code stays readable, with
          less to trace when things break.
        </p>
      </div>
      <Points>
        <Point title="Dense business logic">
          State, derived values, async, and lifecycle live together. Composition
          helps separate concerns into readable chunks.
        </Point>
        <Point title="Logic and state are addressable" delay={50}>
          Every behavior has a name and a home you can point at. A fix starts at
          the class, not a hunt through wiring.
        </Point>
        <Point title="Type-safe as a rule" delay={100}>
          Classes pair naturally with TypeScript and JSDocs, to surface types
          and intent where the work is.
        </Point>
        <Point title="Class instances are just objects" delay={150}>
          The instance is the source of truth. Log it, assert on it, or bind it
          to <code>window</code> to inspect directly.
        </Point>
      </Points>
    </Section>
  );
}

style(Vibe, {
  _head: { maxWidth: 672, marginBottom: 48 },
  _h2: { marginBottom: 20, $md: { fontSize: '3rem', lineHeight: 1 } },
  _lead: { $md: { fontSize: '1.25rem', lineHeight: 1.4 } }
});

/** Text a rainbow runs across, once, as it comes into view. */
class Rainbow extends Component {
  seen = false;

  root = ref<HTMLSpanElement>((element) => {
    const observer = new IntersectionObserver(
      ([{ isIntersecting }]) => {
        if (!isIntersecting) return;

        this.seen = true;
        observer.disconnect();
      },
      { rootMargin: '0px 0px -40% 0px', threshold: 0.75 }
    );

    observer.observe(element);
    return () => observer.disconnect();
  });

  render() {
    const { props, root, seen } = this;

    return (
      <span _text ref={root}>
        {props.children}
        <span
          _over
          style={{ animationPlayState: seen ? 'running' : 'paused' }}
          aria-hidden="true">
          {props.children}
        </span>
      </span>
    );
  }
}

style(Rainbow, {
  _text: { position: 'relative', display: 'inline-block' },
  _over: {
    position: 'absolute',
    inset: 0,
    opacity: 0,
    color: 'transparent',
    backgroundImage:
      'linear-gradient(90deg, #ff375f, #ff9f0a, #ffd60a, #30d158, #64d2ff, #0a84ff, #bf5af2, #ff375f)',
    backgroundSize: '300% 100%',
    backgroundClip: 'text',
    animation: 'rainbow 2s cubic-bezier(0.22, 1, 0.36, 1) both',
    $still: { display: 'none' }
  }
});
