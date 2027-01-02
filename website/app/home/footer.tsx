import { Link } from '@expressive/web';

import { Community } from '../community';
import { Logo } from '../logo';
import { SECTIONS } from '../sections';
import { style } from './style';

export function Footer({
  name = 'Expressive MVC',
  docs = '/mvc/introduction'
}: {
  name?: string;
  docs?: string;
}) {
  return (
    <footer>
      <nav _sections aria-label="Sections">
        {SECTIONS.map(({ to, label }) => (
          <Link _link key={to} to={to}>
            {label}
          </Link>
        ))}
      </nav>
      <div _inner>
        <div _name>
          <Logo size={24} />
          {name} · MIT © Gabe Klein
        </div>
        <nav>
          <Link _link to={docs}>
            Docs
          </Link>
          <Link _link to="/examples">
            All examples
          </Link>
          <Community _link />
        </nav>
      </div>
    </footer>
  );
}

style(Footer, ($) => ({
  _footer: {
    edge: 'Top',
    $xl: { paddingInlineStart: 'var(--side, 0px)' }
  },
  _inner: {
    display: 'grid',
    justifyItems: 'center',
    gap: 24,
    maxWidth: 1080,
    margin: [0, 'auto'],
    padding: [40, 24],
    fontSize: '0.875rem',
    color: $.soft,
    $sm: { row: true, justifyContent: 'space-between' }
  },
  _name: { row: 10 },
  _sections: {
    maxWidth: 1080,
    margin: [0, 'auto'],
    padding: [40, 24, 0],
    fontSize: '0.875rem',
    color: $.soft
  },
  _nav: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: [8, 24]
  },
  _link: { ':hover': { color: $.ink } }
}));
