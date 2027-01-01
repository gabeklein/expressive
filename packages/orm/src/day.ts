const DAY = /^(\d{4})-(\d\d)-(\d\d)/;

/** The local calendar day of a Date, as `YYYY-MM-DD`. */
export function day(date: Date){
  const pad = (part: number, size = 2) => String(part).padStart(size, "0");
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local midnight of the day a string starts with - none if it doesn't start with one. */
export function midnight(text: string){
  const found = DAY.exec(text);

  if (found)
    return new Date(+found[1], +found[2] - 1, +found[3]);
}

/** `value` as a calendar day if it is a Date. */
export function daily(value: unknown){
  return value instanceof Date ? day(value) : value;
}

/** Whether `field` holds a calendar day, which each side reads in its own time zone. */
export const daylong = (field: { datatype: string, kind?: unknown }) => field.kind === Date && field.datatype == "date";
