import { style } from '../home/style';

/** The command above it in use, as it was run. */
const RUNS = [
  ['Ann -n 2', 'Hello, Ann!\nHello, Ann!'],
  ['Ann -n x', '--times: "x" is not a number.\nUsage: greet [options] <name>']
];

export function Tries() {
  return (
    <pre tabIndex={0} role="group" aria-label="Output">
      {RUNS.map(([args, output]) => (
        <span key={args}>
          <b>$ greet {args}</b>
          {`\n${output}`}
        </span>
      ))}
    </pre>
  );
}

style(Tries, ($) => ({
  _pre: {
    display: 'grid',
    gap: 10,
    margin: [12, 0, 0],
    padding: [14, 16],
    overflowX: 'auto',
    fontFamily: $.mono,
    fontSize: '12.5px',
    lineHeight: 1.45,
    color: $.soft,
    background: $.fill,
    edge: true,
    borderRadius: $.radius
  },
  _b: { fontWeight: 500, color: $.ink }
}));
