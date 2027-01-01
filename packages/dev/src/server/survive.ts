/** How `@expressive/orm` marks an error that refuses a statement, with what it was. */
const REFUSED = Symbol.for("@expressive/orm.refused");
/** Set once a copy of this listens, as each built app in a process holds its own. */
const LISTENING = Symbol.for("@expressive/dev#survive");

/** Log a statement `@expressive/orm` refused that nobody awaited, as a request could otherwise end the server by it. Any other unhandled rejection is left to the runtime. */
export function survive() {
  const shared = globalThis as { [LISTENING]?: boolean };

  if (!shared[LISTENING]) process.on("unhandledRejection", unhandled);

  shared[LISTENING] = true;
}

export function unhandled(reason: unknown) {
  const refused = (reason as { [REFUSED]?: string } | undefined)?.[REFUSED];

  if (refused) return console.error(`Refused a ${refused} nobody awaits:`, reason);
  if (process.listenerCount("unhandledRejection") > 1) return;

  // Rejected again with no listener, it gets the runtime's own treatment, flags included - once those rejected beside it were heard.
  queueMicrotask(() => {
    process.off("unhandledRejection", unhandled);
    void Promise.reject(reason);
    setImmediate(() => process.off("unhandledRejection", unhandled).on("unhandledRejection", unhandled));
  });
}
