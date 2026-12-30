import { Link, Router } from '@expressive/web';
import { Component, get, ref } from '@expressive/mvc';

import { Icon } from './icon';
import { framing, SECTIONS } from './sections';
import { style } from './style';

/** Names the section being read, over a menu of the others. */
export class Switcher extends Component {
  router = get(Router);
  open = false;

  toggle = ref<HTMLButtonElement>();
  root = ref<HTMLDivElement>((root) => {
    const outside = ({ target }: Event) => {
      if (!root.contains(target as Node)) this.open = false;
    };

    const escape = (event: KeyboardEvent) => {
      if (event.key != 'Escape' || !this.open) return;

      event.stopPropagation();
      this.open = false;
      this.toggle.current?.focus();
    };

    addEventListener('pointerdown', outside);
    addEventListener('focusin', outside);
    root.addEventListener('keydown', escape);

    return () => {
      removeEventListener('pointerdown', outside);
      removeEventListener('focusin', outside);
      root.removeEventListener('keydown', escape);
    };
  });

  render() {
    const { is, open, root, router, toggle } = this;
    const here = framing(router.path);

    return (
      <div ref={root}>
        <button
          ref={toggle}
          type="button"
          aria-expanded={open}
          aria-label={`Section: ${here?.label}`}
          onClick={() => (is.open = !open)}>
          {here?.label}
          <Icon of="updown" />
        </button>
        {open && (
          <nav aria-label="Sections" onClick={() => (is.open = false)}>
            {SECTIONS.map(({ to, label, about }) => (
              <Link
                _item
                _here={to == here?.to}
                aria-current={to == here?.to || undefined}
                key={to}
                to={to}>
                <strong>{label}</strong>
                <small>{about}</small>
              </Link>
            ))}
            <hr />
            <Link _item to="/examples">
              <strong>Playground</strong>
              <small>Every example, with its source</small>
            </Link>
          </nav>
        )}
      </div>
    );
  }
}

style(Switcher, ($) => ({
  _div: { position: 'relative' },
  _button: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    padding: [8, 10],
    fontWeight: 600,
    color: $.ink,
    background: $.paper,
    edge: true,
    borderRadius: 8,
    ':hover': { background: $.fill }
  },
  _nav: {
    display: 'grid',
    gap: 2,
    position: 'absolute',
    top: 'calc(100% + 6px)',
    insetInline: 0,
    zIndex: 5,
    padding: 6,
    background: $.paper,
    edge: true,
    borderRadius: 10,
    boxShadow: '0 12px 24px rgb(0 0 0 / 0.12)'
  },
  _item: {
    display: 'grid',
    padding: [8, 10],
    lineHeight: 1.4,
    borderRadius: 7,
    ':hover': { background: $.fill }
  },
  _here: { background: $.fill },
  _strong: { fontWeight: 600, color: $.ink },
  _small: { fontSize: '0.75rem', color: $.soft },
  _hr: { width: '100%', margin: [4, 0], border: 0, edge: 'Top' }
}));
