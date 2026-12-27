import { Link } from '@expressive/dev';

import { fade } from '../style';
import { style } from './style';

export function Open({ example }: { example: string }) {
  return (
    <div>
      <Link _link to={`/examples/${example}`}>
        Open in Playground →
      </Link>
    </div>
  );
}

style(Open, ($) => ({
  margin: [16, 8, 0, 0],
  textAlign: 'end',
  _link: {
    fontSize: '0.875rem',
    fontWeight: 500,
    color: fade($.ink, 50),
    ':hover': { color: $.ink }
  }
}));
