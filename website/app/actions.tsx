import { Icon } from './icon';
import { style } from './style';

/** What can be done with a running example, over its corner. */
export function Actions({ of, restart }: { of: string; restart: () => void }) {
  const sandbox = async () => {
    const { openSandbox } = await import('./sandbox');

    await openSandbox(of);
  };

  return (
    <div>
      <button
        type="button"
        aria-label="Restart example"
        title="Restart example"
        onClick={restart}>
        <Icon of="restart" />
      </button>
      <button
        type="button"
        aria-label="Open in CodeSandbox"
        title="Open in CodeSandbox"
        onClick={sandbox}>
        <Icon of="external" />
      </button>
    </div>
  );
}

style(Actions, ($) => ({
  _div: {
    display: 'flex',
    gap: 4,
    position: 'absolute',
    right: 8,
    bottom: 8,
    $coarse: { gap: 8 }
  },
  _button: {
    display: 'grid',
    placeItems: 'center',
    width: 32,
    height: 32,
    color: $.soft,
    background: $.paper,
    edge: true,
    borderRadius: 6,
    boxShadow: '0 1px 2px rgb(0 0 0 / 0.05)',
    ':hover': { color: $.ink },
    $coarse: { width: 44, height: 44 }
  }
}));

/** Turns an example and its source from side by side to one above the other. */
export function Split({
  stacked,
  toggle
}: {
  stacked: boolean;
  toggle: () => void;
}) {
  const label = `Split panels ${stacked ? 'vertically' : 'horizontally'}`;

  return (
    <button type="button" aria-label={label} title={label} onClick={toggle}>
      <Icon of={stacked ? 'columns' : 'rows'} />
    </button>
  );
}

style(Split, ($) => ({
  _button: {
    display: 'none',
    placeItems: 'center',
    position: 'absolute',
    top: 8,
    right: 8,
    width: 42,
    height: 42,
    color: $.soft,
    background: $.paper,
    edge: true,
    borderRadius: 6,
    boxShadow: '0 1px 2px rgb(0 0 0 / 0.05)',
    ':hover': { color: $.ink },
    $sm: { display: 'grid' }
  }
}));
