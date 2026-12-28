import type { JSX } from '@expressive/dom';
import type { Component } from '@expressive/mvc';

import { style } from './css';

type HeadingProps = JSX.IntrinsicElements['h1'] & {
  /** Default 1. */
  level?: 1 | 2 | 3 | 4 | 5 | 6;
};

export const Heading = ({
  level = 1,
  ...rest
}: HeadingProps): Component.Node => {
  const Tag = `h${level}` as 'h1';

  return <Tag {...rest} />;
};

style(Heading, {
  margin: [24, 0, 16],
  lineHeight: 1.3
});

export const Text = (props: JSX.IntrinsicElements['p']): Component.Node => (
  <p {...props} />
);

style(Text, {
  margin: [16, 0],
  fontSize: 16,
  lineHeight: '24px'
});

export const Hr = (props: JSX.IntrinsicElements['hr']): Component.Node => (
  <hr {...props} />
);

style(Hr, {
  width: '100%',
  margin: [24, 0],
  border: 'none',
  borderTop: '1px solid #eaeaea'
});

type LinkProps = JSX.IntrinsicElements['a'] & { href: string };

export const Link = (props: LinkProps): Component.Node => (
  <a target="_blank" {...props} />
);

style(Link, {
  color: '#067df7',
  textDecoration: 'none'
});

type ButtonProps = LinkProps & {
  /** Space around the label in px, `[block, inline]`. Default `[12, 20]`. */
  padding?: readonly [block: number, inline: number];
};

/**
 * A link drawn as a button, padded in Outlook on Windows too.
 *
 * Set space with `padding`, not `style`: Outlook ignores a link's own padding and gets stretched spaces instead.
 */
export const Button = ({
  children,
  padding = [12, 20],
  style,
  ...rest
}: ButtonProps): Component.Node => {
  const [block, inline] = padding;
  // Outlook stretches a hair space to 5px a side at most.
  const count = Math.max(1, Math.ceil(inline / 10));
  const width = `mso-font-width:${(inline / count / 2) * 100}%`;
  const raise = `mso-text-raise:${(block * 2 * 3) / 4}`;
  const spaces = '&#8202;'.repeat(count);

  return (
    <a
      target="_blank"
      {...rest}
      style={[{ padding: `${block}px ${inline}px` }, style]}>
      <span
        innerHTML={`<!--[if mso]><i style="${width};${raise}" hidden>${spaces}</i><![endif]-->`}
      />
      <span _label style={{ msoTextRaise: `${(block * 3) / 4}px` } as {}}>
        {children}
      </span>
      <span
        innerHTML={`<!--[if mso]><i style="${width}" hidden>${spaces}&#8203;</i><![endif]-->`}
      />
    </a>
  );
};

style(Button, {
  display: 'inline-block',
  maxWidth: '100%',
  borderRadius: 4,
  backgroundColor: '#000000',
  color: '#ffffff',
  fontSize: 16,
  lineHeight: '24px',
  textAlign: 'center',
  textDecoration: 'none',
  msoPaddingAlt: 0,
  _label: {
    display: 'inline-block',
    maxWidth: '100%',
    lineHeight: '120%',
    msoPaddingAlt: 0
  }
});
