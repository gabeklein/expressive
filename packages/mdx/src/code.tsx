import { Component, ref } from '@expressive/mvc';
import type { JSX } from '@expressive/dev';

import { style } from './theme';

export function Code(props: JSX.IntrinsicElements['code']) {
  return <code {...props} />;
}

style(Code, ($) => ({
  fontFamily: $.mono,
  ':not(pre *)': {
    padding: 3,
    fontSize: '0.8125em',
    fontWeight: 400,
    color: $.ink,
    background: $.fill,
    edge: true,
    borderRadius: 5,
    overflowWrap: 'break-word'
  }
}));

/** A fenced block, under its title if it has one, with a button to copy it. */
export class Pre extends Component {
  copied = false;
  block = ref<HTMLPreElement>();

  protected new() {
    this.get(({ copied }) => {
      if (!copied) return;

      const timer = setTimeout(() => (this.copied = false), 1500);
      return () => clearTimeout(timer);
    });
  }

  async copy() {
    await navigator.clipboard.writeText(this.block.current!.textContent!);
    this.copied = true;
  }

  render() {
    const { block, copied, copy, props } = this;
    const { children, 'data-title': title } = props as {
      children?: Component.Node;
      'data-title'?: string;
    };

    return (
      <div _block>
        {title && <div _title>{title}</div>}
        <pre ref={block} role="group" aria-label="Code" tabIndex={0}>
          {children}
        </pre>
        <button
          type="button"
          aria-label={copied ? 'Copied' : 'Copy code'}
          onClick={copy}>
          <svg
            viewBox="0 0 24 24"
            width={16}
            height={16}
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true">
            <path
              d={copied ? 'm5 13 4 4L19 7' : 'M9 9h11v11H9zM5 15H4V4h11v1'}
            />
          </svg>
        </button>
      </div>
    );
  }
}

style(Pre, ($) => ({
  _block: {
    position: 'relative',
    margin: [$.gap, 0],
    edge: true,
    borderRadius: $.radius,
    background: $.raised
  },
  _title: {
    padding: [10, 48, 10, 16],
    edge: 'Bottom',
    fontFamily: $.mono,
    fontSize: '0.75rem',
    lineHeight: '20px',
    color: $.soft
  },
  _pre: {
    '--mdx-inset': '16px',
    margin: 0,
    padding: [14, 16],
    overflowX: 'auto',
    fontFamily: $.mono,
    fontSize: '13px',
    lineHeight: 1.43
  },
  _button: {
    bare: true,
    display: 'grid',
    padding: 4,
    position: 'absolute',
    top: 11,
    right: 8,
    background: 'inherit',
    borderRadius: 6,
    ':not(:hover)': { color: $.soft }
  }
}));
