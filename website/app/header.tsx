import { Link, Router } from '@expressive/web';
import { Component, get } from '@expressive/mvc';
import { Search, ThemeToggle } from '@expressive/mdx';

import { Community } from './community';
import { Logo } from './logo';
import { framing } from './sections';
import { fade, style } from './style';
import { Switcher } from './switcher';

/** Over every page. */
export class Header extends Component {
  router = get(Router);

  render() {
    return (
      <header _docs={!!framing(this.router.path)}>
        <Link _brand to="/" aria-label="Expressive">
          <Logo />
          <span>Expressive</span>
        </Link>
        <Switcher />
        <div _tools>
          <Find />
          <Community bar _community />
          <div _theme>
            <ThemeToggle />
          </div>
        </div>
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
    viewTransitionName: 'site-header',
    height: 56,
    paddingInline: 'max(16px, calc(50% - 760px))',
    edge: 'Bottom',
    background: fade($.paper, 80),
    backdropFilter: 'blur(16px)'
  },
  _brand: {
    row: 10,
    fontFamily: 'Nunito, sans-serif',
    fontWeight: 700,
    whiteSpace: 'nowrap',
    color: $.ink,
    _span: { '@media (max-width: 359px)': { display: 'none' } }
  },
  _tools: { row: 8, marginInlineStart: 'auto' },
  _community: { display: 'none', $md: { display: 'flex' } },
  _theme: { padding: 1, edge: true, borderRadius: 99 },
  /** Room for the button which opens the pages. */
  _docs: { $narrow: { paddingInlineEnd: 52 } }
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
    $lg: { width: 240, padding: [6, 6, 6, 10] }
  },
  _span: { display: 'none', $lg: { display: 'block' } },
  _kbd: { display: 'none', fontSize: '0.75rem', $lg: { display: 'block' } }
}));
