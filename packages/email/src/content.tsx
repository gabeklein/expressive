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

/** A link drawn as a button. Its padding holds in Outlook on Windows too, where a link's is ignored. */
export const Button = (props: LinkProps): Component.Node => (
  <a target="_blank" {...props} />
);

style(Button, {
  display: 'inline-block',
  padding: [12, 20],
  maxWidth: '100%',
  borderRadius: 4,
  backgroundColor: '#000000',
  color: '#ffffff',
  fontSize: 16,
  lineHeight: '24px',
  textAlign: 'center',
  textDecoration: 'none'
});
