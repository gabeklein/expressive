/** A render's writes to props, and the hook updates they caused - held until it commits. */
export interface Writer {
  open?: boolean;
  held: Set<() => void>;
}

export interface Caused {
  cause?: Writer;
}

let current: Writer | undefined;

export const writer = () => current;

/** Run a write React makes while rendering. Hooks it reaches name `by` as their cause. */
export function writing(by: Writer, write: () => void) {
  current = by;

  try {
    write();
  } finally {
    current = undefined;
  }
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
