import { Link } from '@expressive/web';

import { Community } from '../community';
import { Logo } from '../logo';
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
      <div _inner>
        <div _name>
          <Logo size={24} />
          {name} · MIT © 2026 Gabe Klein
        </div>
        <nav>
          <Link _link to={docs}>
            Docs
          </Link>
          <Link _link to="/examples">
            Playground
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
  _nav: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: [8, 24]
  },
  _link: { ':hover': { color: $.ink } }
}));
