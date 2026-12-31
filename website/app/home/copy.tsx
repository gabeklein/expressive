import { Component } from '@expressive/mvc';

import { style } from './style';

/** A command, copied when pressed. */
export class Copy extends Component {
  label = '';
  command = '';
  copied = false;

  async copy() {
    await navigator.clipboard.writeText(this.command);
    this.copied = true;
    setTimeout(() => (this.copied = false), 1400);
  }

  render() {
    const { command, copied, copy, label } = this;

    return (
      <button type="button" onClick={copy}>
        <span _label>{label}</span>
        <span _line>
          <span _command>{command}</span>
          <small>{copied ? 'copied' : 'copy'}</small>
        </span>
      </button>
    );
  }
}

style(Copy, ($) => ({
  _button: {
    display: 'grid',
    gap: 4,
    width: '100%',
    padding: [10, 16],
    textAlign: 'start',
    background: $.fill,
    edge: true,
    borderRadius: 8,
    ':hover': { background: $.raised }
  },
  _label: {
    fontSize: '11px',
    lineHeight: 1.5,
    letterSpacing: '0.1em',
    textTransform: 'uppercase',
    color: $.soft
  },
  _line: { row: 16, justifyContent: 'space-between' },
  _command: {
    minWidth: 0,
    fontFamily: $.mono,
    fontSize: '0.875rem',
    lineHeight: '20px',
    overflowWrap: 'break-word'
  },
  _small: { fontSize: '0.75rem', color: $.soft }
}));
