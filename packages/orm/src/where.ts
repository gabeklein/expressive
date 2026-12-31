import type { Type } from './Type';

/** A filter operator and its value, from `equal`, `isIn` and the other operator helpers. */
class Where {
  skip?: boolean;

  constructor(public op?: string, public value?: any) {
    if (arguments.length > 1 && value === undefined)
      this.skip = true;
  }
}

/**
 * Match values equal to `value`.
 *
 * Given `undefined`, the condition is dropped - true of every operator taking a value.
 */
const equal = (value: any) => new Where('=', value);
/** Match values greater than `value`. */
const greaterThan = (value: any) => new Where('>', value);
/** Match values less than `value`. */
const lessThan = (value: any) => new Where('<', value);
/** Match values greater than or equal to `value`. */
const greaterThanOrEqual = (value: any) => new Where('>=', value);
/** Match values less than or equal to `value`. */
const lessThanOrEqual = (value: any) => new Where('<=', value);
/** Match values other than `value`. A missing value never matches. */
const notEqual = (value: any) => new Where('!=', value);
/**
 * Match text against a `LIKE` pattern - `%` any run, `_` one character.
 *
 * Compares the stored text, so it matches inside a `json()` column. Case-sensitive on `Memory.new()`; ASCII case-insensitive on SQLite.
 */
const isLike = (value: any) => new Where('LIKE', value);
/** Match a missing value. In a filter object `null` does the same. */
const isNull = () => new Where('IS NULL');
/** Match any present value. */
const notNull = () => new Where('IS NOT NULL');
/** Order by the property, ascending - alone, or in an array beside conditions. */
const asc = () => new Where('asc');
/** Order by the property, descending. */
const desc = () => new Where('desc');
/** Match any of `values`. An empty list matches nothing. */
const isIn = (values: any[]) => new Where('IN', values);
/**
 * Match none of `values`.
 *
 * An empty list matches every row on SQL; on `Memory.new()`, every row with a value.
 */
const notIn = (values: any[]) => new Where('NOT IN', values);

const missing = (value: unknown) => value === undefined || value instanceof Where && !!value.skip;

/** Throw if a filter meant for one row was given a value that is missing - without its condition, it matches another row. */
function whole(name: string, where: Type.Filter<any> = {}){
  for (const key of Object.keys(where))
    if ([where[key]].flat().some(missing))
      throw new Error(`${name}.one() was given ${key} as undefined, so it could match any row. Check the value first, or leave ${key} out.`);
}

/** A filter without the conditions whose value is missing. */
function known(where: Type.Filter<any>): Type.Filter<any> {
  return Object.fromEntries(Object.entries(where)
    .map(([key, value]) => [key, Array.isArray(value) ? value.filter(item => !missing(item)) : value])
    .filter(([, value]) => !missing(value)));
}

function buildConstraints(where: Type.Filter<any>) {
  const constraints: Type.Constraint[] = [];

  for (const key of Object.keys(where)) {
    let field = where[key] as Where | Where[];

    if (!Array.isArray(field))
      field = [field];

    for (const val of field) {
      if (missing(val))
        continue;

      constraints.push(
        val instanceof Where ? [key, val.op || "=", val.value] :
        val === null ? [key, "IS NULL", undefined] :
        [key, '=', val]
      )
    }
  }

  return constraints;
}

const ordered = ([, op]: Type.Constraint) => op == "asc" || op == "desc";

/** The orders among constraints, less those of a column they fix to one value. */
function orders(constraints: Type.Constraint[]) {
  const fixed = new Set(constraints.filter(([, op]) => op == "=" || op == "IS NULL").map(([key]) => key));

  return constraints.filter(constraint => ordered(constraint) && !fixed.has(constraint[0]));
}

function named({ fields, name }: Type.Class, key: string) {
  if (!fields.has(key))
    throw new Error(`${name}.${key} isn't a column, so a filter can't name it. To match an entity, give its id.`);
}

/** Constraints checked to name columns, less an order repeated on one - the first given holds. */
function distinct(type: Type.Class, constraints: Type.Constraint[]) {
  const ordered = new Set<string>();

  return constraints.filter(([key, op]) => {
    if (op == "OR")
      return true;

    named(type, key);
    return op != "asc" && op != "desc" || !ordered.has(key) && ordered.add(key);
  });
}

/** Constraints of a filter, every property it has checked to be a column - one that is `undefined` too. */
function within(type: Type.Class, where: Type.Filter<any> = {}) {
  for (const key of Object.keys(where))
    named(type, key);

  return distinct(type, buildConstraints(where));
}

export {
  buildConstraints,
  distinct,
  known,
  ordered,
  orders,
  whole,
  within,
  Where,
  equal,
  greaterThan,
  lessThan,
  greaterThanOrEqual,
  lessThanOrEqual,
  notEqual,
  isLike,
  isNull,
  notNull,
  isIn,
  notIn,
  asc,
  desc
}