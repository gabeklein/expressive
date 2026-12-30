import { Component, ref } from '@expressive/mvc';

import { Icon } from '../icon';
import { style } from './style';

/** A file of `snippets/`, highlighted at build. */
export class Snippet extends Component {
  of = { html: '', tokens: 0 };
  /** With line numbers, and about how many tokens it takes to write. */
  counted = false;
  copied = false;
  code = ref<HTMLElement>();

  async copy() {
    await navigator.clipboard.writeText(this.code.current!.textContent!);
    this.copied = true;
    setTimeout(() => (this.copied = false), 1500);
  }

  render() {
    const { code, copied, copy, counted, of } = this;

    return (
      <figure>
        <pre tabIndex={0} role="group" aria-label="Code">
          <code
            ref={code}
            data-numbered={counted || undefined}
            innerHTML={of.html}
          />
        </pre>
        <button
          type="button"
          aria-label={copied ? 'Copied' : 'Copy code'}
          onClick={copy}>
          <Icon of={copied ? 'check' : 'clipboard'} />
        </button>
        {counted && <small>~{of.tokens} tokens</small>}
      </figure>
    );
  }
}

style(Snippet, ($) => ({
  _figure: {
    position: 'relative',
    margin: 0,
    background: $.raised,
    edge: true,
    borderRadius: $.radius,
    boxShadow: '0 1px 2px rgb(0 0 0 / 0.05)'
  },
  _pre: {
    margin: 0,
    padding: [14, 16],
    overflowX: 'auto',
    borderRadius: $.radius
  },
  _code: {
    display: 'block',
    width: 'max-content',
    padding: 0,
    fontFamily: $.mono,
    fontSize: '13px',
    lineHeight: 1.43,
    background: 'none'
  },
  _button: {
    display: 'grid',
    padding: 6,
    position: 'absolute',
    top: 10,
    right: 8,
    color: $.soft,
    background: 'inherit',
    borderRadius: 6,
    boxShadow: `-10px 0 8px 2px ${$.raised}, 6px 0 0 2px ${$.raised}`,
    ':hover': { color: $.ink }
  },
  _small: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    padding: [2, 6],
    fontFamily: $.mono,
    fontSize: '10px',
    color: $.soft,
    background: $.raised,
    borderRadius: 4,
    boxShadow: '0 1px 2px rgb(0 0 0 / 0.05)',
    pointerEvents: 'none'
  }
}));
