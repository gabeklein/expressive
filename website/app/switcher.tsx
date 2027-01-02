import { Link, Router } from '@expressive/web';
import { Component, get, ref } from '@expressive/mvc';

import { Community } from './community';
import { Icon } from './icon';
import { Logo } from './logo';
import { SECTIONS, trim, within } from './sections';
import { fade, style } from './style';

const WHOLE = {
  to: '/',
  label: 'Framework',
  about: 'Whole apps, made of classes'
};

/** Between one entry of the menu and the next, in milliseconds. */
const STAGGER = 14;

/** Names the section being read, over a menu of them all. */
export class Switcher extends Component {
  router = get(Router);
  open = false;

  toggle = ref<HTMLButtonElement>();
  choose() {
    this.toggle.current?.focus({ preventScroll: true });
    this.open = false;
  }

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
    const { choose, is, open, root, router, toggle } = this;
    const here = within(router.path);
    const label = here?.label ?? WHOLE.label;
    const at = here?.to ?? trim(router.path);

    return (
      <div _root ref={root}>
        <button
          _open={open}
          ref={toggle}
          type="button"
          aria-expanded={open}
          aria-label={here ? `Section: ${label}` : 'Sections'}
          onClick={() => (is.open = !open)}>
          {label}
          <span _mark _turned={open}>
            <Icon of="down" size={14} />
          </span>
        </button>
        {open && (
          <nav aria-label="Sections" onClick={choose}>
            {[WHOLE, ...SECTIONS].map(({ to, label, about }, i) => (
              <Link
                _item
                _here={to == at}
                aria-current={to == at || undefined}
                _whole={to == WHOLE.to}
                key={to}
                style={{ animationDelay: `${i * STAGGER}ms` }}
                to={to}>
                {to == WHOLE.to && (
                  <span _logo>
                    <Logo size={36} />
                  </span>
                )}
                <strong>{label}</strong>
                <small>{about}</small>
              </Link>
            ))}
            <hr />
            <Link
              _item
              style={{ animationDelay: `${(SECTIONS.length + 1) * STAGGER}ms` }}
              to="/examples">
              <strong>All examples</strong>
              <small>Each one running beside its source</small>
            </Link>
            <div _community>
              <Community _place />
            </div>
          </nav>
        )}
      </div>
    );
  }
}

style(Switcher, ($) => ({
  _root: {
    $md: { position: 'relative', marginInlineStart: 4 }
  },
  _button: {
    pill: [0, 0],
    gap: 4,
    height: 30,
    padding: [0, 8, 0, 12],
    $coarse: { height: 36 },
    fontSize: '0.875rem',
    fontWeight: 500,
    color: $.ink,
    background: fade($.fill, 50),
    edge: true,
    ':hover': { background: $.fill }
  },
  _open: { background: $.fill },
  _mark: {
    display: 'flex',
    color: $.soft,
    transition: { transform: 150 },
    $still: { transition: 'none' }
  },
  _turned: { transform: 'rotate(180deg)' },
  _nav: {
    display: 'grid',
    gap: 2,
    position: 'absolute',
    inset: [6, 12, 'auto'],
    maxHeight: 'calc(100dvh - 24px)',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    fontSize: '0.875rem',
    padding: 6,
    background: $.raised,
    edge: true,
    borderRadius: 14,
    boxShadow: '0 12px 32px light-dark(rgb(0 0 0 / 0.12), rgb(0 0 0 / 0.5))',
    animation: 'settle 120ms ease-out',
    $still: { animation: 'none' },
    $md: { inset: [-2, 'auto', 'auto', -4], width: 278 }
  },
  _item: {
    display: 'grid',
    padding: [6, 10],
    lineHeight: 1.4,
    borderRadius: 8,
    animation: 'arrive 160ms ease-out backwards',
    $still: { animation: 'none' },
    ':hover': { background: $.fill }
  },
  /** The menu covers the site's own mark, where there is no room beside it. */
  _whole: {
    gridTemplateColumns: 'auto 1fr',
    columnGap: 12,
    $md: { gridTemplateColumns: '1fr' }
  },
  _logo: {
    display: 'flex',
    alignItems: 'center',
    gridRow: '1 / span 2',
    $md: { display: 'none' }
  },
  _here: {
    background: fade($.accent, 12),
    ':hover': { background: fade($.accent, 12) },
    _strong: { color: $.accent }
  },
  _community: {
    row: 8,
    justifyContent: 'center',
    marginTop: 4,
    paddingTop: 4,
    edge: 'Top',
    $md: { display: 'none' }
  },
  _place: { padding: [8, 10], color: $.soft },
  _strong: { fontWeight: 500, color: $.ink },
  _small: { fontSize: '0.75rem', color: $.soft },
  _hr: { width: '100%', margin: [4, 0], border: 0, edge: 'Top' }
}));
