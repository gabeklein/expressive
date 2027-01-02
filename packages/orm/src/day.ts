const DAY = /^\s*(\d{4})[-/](\d\d?)[-/](\d+)/;
const MONTH = /^\d{4}(-\d\d)?$/;

/** The day a string starts with, as `YYYY-MM-DD` - or the month or year it is. */
function written(text: string){
  const [, ...day] = DAY.exec(text) || [];

  if (day.length)
    return day.map(part => part.padStart(2, "0")).join("-");

  return MONTH.test(text) ? text : undefined;
}

/** The local calendar day of a Date, as `YYYY-MM-DD`. */
export function day(date: Date){
  const pad = (part: number, size = 2) => String(part).padStart(size, "0");
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local midnight of the day a string starts with, the first for a month or year - none if it starts with neither. */
export function midnight(text: string){
  const day = written(text);

  if (day)
    return new Date(day + "T00:00");
}

/** Whether a string starts with a day the calendar doesn't have, such as `2027-02-30` or `2027/2/30`, which `Date` may roll over. */
export function misdated(text: string){
  const day = written(text);

  if (!day)
    return false;

  const date = new Date(day + "T00:00Z");

  return isNaN(date.getTime()) || !date.toISOString().startsWith(day);
}

/** `value` as a calendar day if it is a Date. */
export function daily(value: unknown){
  return value instanceof Date ? day(value) : value;
}

/** Whether `field` holds a calendar day, which each side reads in its own time zone. */
export const daylong = (field: { datatype: string, kind?: unknown }) => field.kind === Date && field.datatype == "date";
