import type { Component } from '@expressive/mvc';

import { style } from '../home/style';

/** One thing asked of an agent, what it ran and what it said. */
export function Exchange({
  ask,
  ran = [],
  say,
  framed
}: {
  ask: string;
  /** Each command, and what came back. */
  ran?: [command: string, answer: string][];
  say: Component.Node;
  framed?: boolean;
}) {
  return (
    <div _framed={framed}>
      <p _ask>{ask}</p>
      {ran.map(([command, answer]) => (
        <div _ran key={command}>
          <b>{command}</b>
          <span>{answer}</span>
        </div>
      ))}
      <p _say>{say}</p>
    </div>
  );
}

style(Exchange, ($) => ({
  _framed: {
    padding: [20, 20, 12],
    background: $.raised,
    edge: true,
    borderRadius: $.radius
  },
  _ask: {
    width: 'fit-content',
    maxWidth: '85%',
    margin: [0, 0, 14, 'auto'],
    padding: [8, 14],
    background: $.fill,
    borderRadius: 16
  },
  _ran: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: [0, 12],
    marginBottom: 6,
    fontFamily: $.mono,
    fontSize: '12.5px',
    lineHeight: 1.6,
    color: $.soft,
    _b: { fontWeight: 500, color: $.accent }
  },
  _say: { margin: [12, 0], lineHeight: 1.5 }
}));
