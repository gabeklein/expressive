import type { JSX } from '@expressive/dom';
import type { Component } from '@expressive/mvc';

import { style } from './css';

export type ContainerProps = JSX.IntrinsicElements['div'];

/** A centered block, 600px wide at most. Set `maxWidth` in its style for another width. */
export const Container = (props: ContainerProps): Component.Node => (
  <div {...props} />
);

style(Container, {
  boxSizing: 'border-box',
  maxWidth: 600,
  margin: '0 auto'
});
