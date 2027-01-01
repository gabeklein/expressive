/** How `@expressive/orm` marks an error that refuses a statement, with what it was. */
const REFUSED = Symbol.for("@expressive/orm.refused");

let surviving = false;

/** Log a statement `@expressive/orm` refused that nobody awaited, as a request could otherwise end the server by it. Any other unhandled rejection still does. */
export function survive() {
  if (!surviving) process.on("unhandledRejection", unhandled);

  surviving = true;
}

export function unhandled(reason: unknown) {
  const refused = (reason as { [REFUSED]?: string } | undefined)?.[REFUSED];

  if (refused) console.error(`Refused a ${refused} nobody awaits:`, reason);
  else if (process.listenerCount("unhandledRejection") === 1) throw reason;
}
