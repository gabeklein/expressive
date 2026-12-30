import { cause } from '@expressive/mvc/host';

export interface Writer {
  open?: boolean;
  held: Set<() => void>;
}

export interface Caused {
  cause?: Writer;
}

export const writer = cause as () => Writer | undefined;

export function writing(by: Writer, write: () => void) {
  by.open = false;
  cause(by, write);
}

/**
 * Update a hook, once the render which caused it commits. Any sooner and React
 * restarts that render, which writes again - for as long as it stays suspended.
 */
export function refresh(hook: Caused, update: () => void) {
  const { cause } = hook;

  hook.cause = undefined;

  if (cause?.open) cause.held.add(update);
  else update();
}

export function settle(by: Writer) {
  const held = [...by.held];

  by.open = false;
  by.held.clear();
  held.forEach((update) => update());
}
