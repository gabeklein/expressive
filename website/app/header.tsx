import { Link, Route } from '@expressive/web';
import { Component, ref } from '@expressive/mvc';
import { Search, ThemeToggle } from '@expressive/mdx';

import { Community } from './community';
import { Icon } from './icon';
import { Logo } from './logo';
import { SECTIONS } from './sections';
import { fade, style } from './style';

export function Brand({ name = 'Expressive MVC' }: { name?: string }) {
  return (
    <Link to="/">
      <Logo />
      {name}
    </Link>
  );
}

style(Brand, ($) => ({
  row: 10,
  fontFamily: 'Nunito, sans-serif',
  fontWeight: 700,
  whiteSpace: 'nowrap',
  color: $.ink
}));

export class Header extends Component {
  menu = false;
  root = ref<HTMLElement>();

  protected new() {
    this.get(({ menu }) => {
      if (!menu) return;

      const escape = ({ key }: KeyboardEvent) => {
        if (key == 'Escape') this.menu = false;
      };
      const press = ({ target }: Event) => {
        if (!this.root.current!.contains(target as Node)) this.menu = false;
      };

      addEventListener('keydown', escape);
      addEventListener('pointerdown', press);

      return () => {
        removeEventListener('keydown', escape);
        removeEventListener('pointerdown', press);
      };
    });
  }

  render() {
    const { is, menu, root } = this;

    return (
      <header ref={root}>
        <Brand />
        <nav aria-label="Site">
          {SECTIONS.map(({ to, label }) => (
            <Tab _wide key={to} to={to}>
              {label}
            </Tab>
          ))}
          <Tab _wide to="/examples">
            Playground
          </Tab>
        </nav>
        <Community bar _wide />
        <Find />
        <div _toggle>
          <ThemeToggle />
        </div>
        <button
          _more
          type="button"
          aria-label="Menu"
          aria-expanded={menu}
          onClick={() => (is.menu = !menu)}>
          <Icon of="down" size={20} />
        </button>
        {menu && (
          <div _menu onClick={() => (is.menu = false)}>
            {SECTIONS.map(({ to, label }) => (
              <Tab key={to} to={to}>
                {label}
              </Tab>
            ))}
            <Tab to="/examples">Playground</Tab>
            <Community _tab />
            <ThemeToggle />
          </div>
        )}
      </header>
    );
  }
}

style(Header, ($) => ({
  _header: {
    row: 8,
    position: 'sticky',
    top: 0,
    zIndex: 40,
    height: 56,
    padding: [0, 16],
    edge: 'Bottom',
    background: fade($.paper, 80),
    backdropFilter: 'blur(16px)'
  },
  _nav: { row: true, marginInlineEnd: 'auto', $md: { marginInlineStart: 12 } },
  _wide: { display: 'none', $md: { display: 'flex' } },
  _toggle: {
    display: 'none',
    $md: { display: 'block', padding: 1, edge: true, borderRadius: 99 }
  },
  _more: {
    display: 'grid',
    padding: 6,
    marginInlineEnd: -6,
    $md: { display: 'none' }
  },
  _menu: {
    display: 'grid',
    justifyItems: 'start',
    position: 'absolute',
    inset: ['100%', 0, 'auto'],
    padding: [8, 12, 12],
    fontSize: '0.875rem',
    background: $.paper,
    edge: 'Bottom',
    boxShadow: '0 12px 24px rgb(0 0 0 / 0.1)',
    $md: { display: 'none' }
  },
  _tab: { padding: [8, 12], color: $.soft }
}));

function Tab({ to, children }: { to: string; children?: Component.Node }) {
  const { path } = Route.get().router;

  const here = `${path}/`.startsWith(`${to}/`);

  return (
    <Link _here={here} aria-current={here || undefined} to={to}>
      {children}
    </Link>
  );
}

style(Tab, ($) => ({
  padding: [8, 10],
  fontSize: '0.875rem',
  color: $.soft,
  transition: { color: 150 },
  ':hover': { color: $.ink },
  _here: { color: $.ink }
}));

/** Search as a field where there is room, else an icon. */
class Find extends Search {}

style(Find, ($) => ({
  _open: {
    flex: 'none',
    width: 36,
    justifyContent: 'center',
    fontSize: '0.875rem',
    background: 'none',
    borderColor: 'transparent',
    borderRadius: 99,
    $sm: { background: fade($.fill, 50), borderColor: $.line },
    $xl: { width: 240, padding: [6, 6, 6, 10] }
  },
  _span: { display: 'none', $xl: { display: 'block' } },
  _kbd: { display: 'none', fontSize: '0.75rem', $xl: { display: 'block' } }
}));
