import type { Component } from '@expressive/mvc';
import { Layout } from '@expressive/ui';

import { style } from './style';

/** Panes to resize, where there is room for them side by side - else a column. */
export class Panes extends Layout {
  Root = Root;
  Handle = Handle;
}

function Root({ children }: { children?: Component.Node }) {
  const { ref, style: tracks } = Panes.get().rootProps;
  const { gridTemplateColumns = 'none', gridTemplateRows = 'none' } = tracks;

  return (
    <div
      ref={ref}
      style={{ '--columns': gridTemplateColumns, '--rows': gridTemplateRows }}>
      {children}
    </div>
  );
}

style(Root, {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  height: '100%',
  $sm: {
    display: 'grid',
    gridTemplateColumns: 'var(--columns)',
    gridTemplateRows: 'var(--rows)',
    gap: 0
  }
});

function Handle(props: { index: number; active: boolean }) {
  return (
    <div>
      <Layout.Handle {...props} />
    </div>
  );
}

style(Handle, { display: 'none', $sm: { display: 'grid' } });
