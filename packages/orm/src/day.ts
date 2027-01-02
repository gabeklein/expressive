const DAY = /^(\d{4})-(\d\d)-(\d\d)/;
const LOOSE = /^\s*(\d{4})[-/](\d\d?)[-/](\d\d?)(?!\d)/;

/** The local calendar day of a Date, as `YYYY-MM-DD`. */
export function day(date: Date){
  const pad = (part: number, size = 2) => String(part).padStart(size, "0");
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local midnight of the day a string starts with - none if it doesn't start with one. */
export function midnight(text: string){
  const found = DAY.exec(text);

  if (!found)
    return;

  const [year, month, date] = [+found[1], +found[2] - 1, +found[3]];
  const local = new Date(year, month, date);

  // The constructor takes a year below 100 as 19xx.
  local.setFullYear(year, month, date);

  return local;
}

/** Whether a string starts with a day the calendar doesn't have, such as `2027-02-30` or `2027/2/30`, which `Date` may roll over. */
export function misdated(text: string){
  const found = LOOSE.exec(text);

  if (!found)
    return false;

  const given = [found[1], found[2].padStart(2, "0"), found[3].padStart(2, "0")].join("-");
  const date = new Date(given + "T00:00:00Z");

  return isNaN(date.getTime()) || !date.toISOString().startsWith(given);
}

/** `value` as a calendar day if it is a Date. */
export function daily(value: unknown){
  return value instanceof Date ? day(value) : value;
}

/** Whether `field` holds a calendar day, which each side reads in its own time zone. */
export const daylong = (field: { datatype: string, kind?: unknown }) => field.kind === Date && field.datatype == "date";
