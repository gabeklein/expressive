import { Link } from '@expressive/web';

import { style } from './style';

export function NotFound() {
  return (
    <main>
      <title>Not Found</title>
      <h1>Not Found</h1>
      <p>This page could not be found.</p>
      <Link _back to="/mvc/introduction">
        Back to Docs
      </Link>
    </main>
  );
}

style(NotFound, ($) => ({
  _main: {
    display: 'grid',
    alignContent: 'center',
    justifyItems: 'center',
    minHeight: 'calc(100dvh - 56px)',
    padding: 16
  },
  _h1: { fontSize: '1.25rem', fontWeight: 700, marginBottom: 8 },
  _p: { marginBottom: 16, color: $.soft },
  _back: {
    pill: [10, 16],
    fontSize: '0.875rem',
    fontWeight: 500,
    color: $.paper,
    background: $.ink
  }
}));
