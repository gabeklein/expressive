import type { JSX } from '@expressive/dom';
import type { Component } from '@expressive/mvc';

import { style } from './css';

type TableProps = JSX.IntrinsicElements['table'];

const LAYOUT = {
  align: 'center',
  width: '100%',
  border: 0,
  cellPadding: 0,
  cellSpacing: 0,
  role: 'presentation'
} as const;

/** A centered block as wide as the email, 600px at most. Set `maxWidth` in its style for another width. */
export const Container = ({
  children,
  ...rest
}: TableProps): Component.Node => (
  <table {...LAYOUT} {...rest}>
    <tbody>
      <tr>
        <td>{children}</td>
      </tr>
    </tbody>
  </table>
);

style(Container, {
  maxWidth: 600
});

/** A full-width block. */
export const Section = ({ children, ...rest }: TableProps): Component.Node => (
  <table {...LAYOUT} {...rest}>
    <tbody>
      <tr>
        <td>{children}</td>
      </tr>
    </tbody>
  </table>
);

/**
 * Columns side by side.
 *
 * Holds `Column`s only: clients move anything else out of the table, and `render` warns of it.
 */
export const Row = ({ children, ...rest }: TableProps): Component.Node => (
  <table {...LAYOUT} {...rest}>
    <tbody>
      <tr>{children}</tr>
    </tbody>
  </table>
);

/** A cell of a `Row`, and the element to pad: Outlook on Windows ignores padding on a table. */
export const Column = (props: JSX.IntrinsicElements['td']): Component.Node => (
  <td {...props} />
);
