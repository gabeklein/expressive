import { style } from './style';

/** A label whose backticks set off code. */
export function CodeLabel({ children }: { children: string }) {
  return (
    <span>
      {children
        .split('`')
        .map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}
    </span>
  );
}

style(CodeLabel, ($) => ({
  _code: {
    position: 'relative',
    top: -1,
    marginRight: 3,
    padding: [1, 4],
    fontFamily: $.mono,
    fontSize: '0.85em',
    background: $.fill,
    edge: true,
    borderRadius: 4
  }
}));
