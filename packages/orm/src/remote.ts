import { Connection, HOOKED, LISTED, merged, NAMED, PLACE, REFERENCED, undo } from './Connection';
import { daily, daylong } from './day';
import type { Query } from './query/Query';
import { type Field, identify, omits, plain, present, row, UNSCOPED } from './Field';
import { RECENT } from './fields';
import { pointer, relations } from './many';
import { match, NULL } from './query/evaluate';
import { now } from './query/Value';
import { guarded, ordering, rewrite, root, select, stepped, tally, Type } from './Type';
import { query } from './query/unpack';
import { buildConstraints, ordered, Where } from './where';

declare namespace Remote {
  /** Values by property name. */
  type Values = Record<string, unknown>;

  /** A primary key as it travels - the id, or a composite key's parts by property. */
  type Id = string | number | Values;

  /** A filter or order by property - `[property, op, value?]`. */
  type Constraint = [property: string, op: Op, value?: unknown];

  /** Operators a request may use. */
  type Op = "=" | "<>" | "!=" | "<" | "<=" | ">" | ">=" | "LIKE" | "IN" | "NOT IN" | "IS NULL" | "IS NOT NULL" | "asc" | "desc";

  /**
   * A request as it travels - classes by the key they are bound under, fields by property, never table or column.
   *
   * `v` is the format's version, `1`; a server refuses any other with code `version`.
   */
  type Request =
    | { v: 1; op: "select"; type: string; where: Constraint[]; limit?: number; offset?: number }
    | { v: 1; op: "insert"; type: string; data: Values; returns?: boolean; conflict?: Conflict }
    | { v: 1; op: "update"; type: string; id: Id; data: Values }
    | { v: 1; op: "remove"; type: string; id: Id };

  /**
   * Why `Remote.handle` refused a request.
   *
   * - `version` - a request format this side doesn't speak.
   * - `malformed` - a request not of the documented shape.
   * - `unknown` - a class not served, or a property not shared.
   * - `invalid` - a value its field refuses, or a write the class forbids.
   * - `denied` - a read or write its rules refuse this caller, or an id with no row inside its `write` filter.
   * - `referenced` - a delete of a row others still refer to. The driver's error is its `cause`.
   * - `failed` - any other failure past validation - a constraint, a hook, the database. The original is its `cause`.
   */
  type Code = "version" | "malformed" | "unknown" | "invalid" | "denied" | "referenced" | "failed";

  /** A refusal from `Remote.handle`, with its `code`. */
  type Error = RemoteError;

  /** How an insert handles an existing row, by property. The server computes its own `update` values. */
  interface Conflict {
    on: string[];
    update?: string[];
  }

  /** Delivers a request to `Remote.handle` on the other side, resolving its result. */
  type Send = (request: Request) => Promise<any>;

  /** What `Remote.handle` serves, and to whom. */
  interface Options<C = unknown> {
    /**
     * Classes served and the properties each shares, by key - read, filtered and written. `id` and key parts are always shared.
     *
     * Given, a class it leaves out is not served. A property not shared is absent from rows and rejected in requests.
     * A key the connection does not serve throws.
     */
    expose?: { [type: string]: readonly string[] };

    /**
     * Runs for each valid request before it does, with the context given to the handler - throw to refuse it.
     *
     * Push onto a select's `where` to narrow the rows it reads.
     */
    check?(request: Request, context: C): void | Promise<void>;
  }
}

const SEND = new WeakMap<Connection, Remote.Send>();

/** A refusal from `Remote.handle` - `code` says why; a `referenced` or `failed` one keeps the original as `cause`. */
class RemoteError extends Error {
  cause?: unknown;

  constructor(public code: Remote.Code, message: string, cause?: unknown){
    super(message);
    this.name = "RemoteError";

    if (cause !== undefined)
      this.cause = cause;
  }
}
const OPS = new Set(["=", "<>", "!=", "<", "<=", ">", ">=", "LIKE", "IN", "NOT IN", "IS NULL", "IS NOT NULL", "asc", "desc"]);
const BARE = new Set(["IS NULL", "IS NOT NULL", "asc", "desc"]);

type Entity = typeof Type & {
  prepare(data: Remote.Values, partial?: boolean): Promise<Record<string, unknown>>;
};

/**
 * A connection forwarding every read and write to another, through `send`.
 *
 * Requests name each class by the key it is bound under and each field by its property, so the far side
 * resolves both against its own classes - tables and columns never leave it. Bind classes as an object,
 * the same keys on both sides. Throws when classes come as an array, or two share a table.
 * Statics by id or filter, relations and instance writes travel; `count`, writes by filter, `Query`,
 * transactions and live rows do not.
 *
 * @example
 * const db = Remote.new({ User, Post }, request => api.database(request));
 */
class Remote extends Connection {
  /** The error `Remote.handle` refuses a request with. */
  static Error = RemoteError;

  constructor(using: Connection.Types, send: Remote.Send){
    if (Array.isArray(using))
      throw new Error("Remote binds classes by key - pass an object of them.");

    super(using);

    const tables = new Map<string, Query.Table>();

    for (const type of this.using) {
      const { ref } = type as Entity;
      const other = tables.get(ref);

      if (other) {
        for (const type of this.using) {
          delete (type as { connection?: unknown }).connection;
          NAMED.delete(type);
          LISTED.delete(type);
        }

        throw new Error(`${other.name} and ${type.name} share table ${ref} - a Remote can't tell them apart.`);
      }

      tables.set(ref, type);
    }

    SEND.set(this, send);
  }

  /**
   * Serve requests from a `Remote` through `connection` - returns a handler taking each request, and a context for `check`.
   *
   * A request is validated, then run by the class `connection` binds under its key, as its own statics run:
   * fields check values, fixed fields reject updates, and fields defaulting
   * to `now` take this side's clock. Hooks run. A refusal is a `Remote.Error` whose `code` says why - see
   * `Remote.Code`; a failure past validation is `Request failed.` with the original as `cause`, so storage
   * details stay here. Errors thrown by `check` or a rule function pass through as they are.
   * A class is served only where it has a static `read`, for selects, or `write`, for the rest.
   * With `expose`, only the classes it names are served.
   *
   * @example
   * class User extends Entity {
   *   protected static read(){ return true }
   * }
   *
   * const serve = Remote.handle(db, { expose: { User: ["name"] } });
   * const database = (request: unknown) => serve(request);
   */
  static handle<C = unknown>(connection: Connection.Ready, options: Remote.Options<C> = {}){
    const { expose, check } = options;

    for (const key in expose) {
      const type = served(connection, key);

      if (!type)
        throw new Error(`Type ${key} in expose is not served by this connection.`);

      for (const field of expose[key].map(name => type.fields.get(name)))
        if (field && !field.read && !field.write)
          throw new Error(`${key}.${field.key} in expose is internal.`);
    }

    return async (input: unknown, ...[context]: unknown extends C ? [context?: C] : [context: C]): Promise<unknown> => {
      const request = valid(input);
      const type = served(connection, request.type);

      if (!type || expose && !Object.hasOwn(expose, request.type))
        throw new RemoteError("unknown", `Type ${request.type} is not served by this connection.`);

      return answer(type, request, expose?.[request.type], check && (request => check(request, context as C))).catch(error => {
        throw hidden(error);
      });
    };
  }

  async select(table: string, constraints: Type.Constraint[], limit?: number, offset?: number){
    const [type, map] = target(this, table);

    if (constraints.some(([, op]) => op == "OR"))
      throw new Error(`${type} is on another server, which can't be asked for a rule's list of filters.`);

    const where = constraints.filter(([column, op]) => map.read(column) || op != "asc" && op != "desc").map(([column, op, value]) => (
      BARE.has(op) ? [map.key(column), op] : [map.key(column), op, value]
    ) as Remote.Constraint);

    const rows: Remote.Values[] = await send(this, { v: 1, op: "select", type, where, limit, offset });

    return rows.map(map.row);
  }

  async insert(table: string, data: Record<string, any>, returns?: boolean, conflict?: Connection.Conflict){
    const [type, map] = target(this, table);
    const request: Remote.Request = { v: 1, op: "insert", type, data: map.values(data), returns };

    if (conflict)
      request.conflict = {
        on: conflict.on.map(map.key),
        update: [...conflict.update || [], ...Object.keys(conflict.set || {})].filter(map.write).map(map.key)
      };

    const row = await send(this, request);

    return row && map.row(row);
  }

  async update(table: string, id: Connection.Key, data: Record<string, any>){
    const [type, map] = target(this, table);
    const values = map.values(data);
    const refused = Object.keys(data).find(map.refuses);

    if (refused)
      throw new RemoteError("denied", `${type}.${map.key(refused)} can't be written.`);

    if (Object.keys(values).length)
      await send(this, { v: 1, op: "update", type, id: map.id(id), data: values });
  }

  async remove(table: string, id: Connection.Key){
    const [type, map] = target(this, table);
    await send(this, { v: 1, op: "remove", type, id: map.id(id) });
  }
}

async function answer(
  type: Entity,
  request: Remote.Request,
  shared?: readonly string[],
  check?: (request: Remote.Request) => unknown,
  decoded?: boolean,
  counted?: boolean
): Promise<unknown> {
  const rule = allowed(type, request.op);
  const primary = type.fields.get("id")!;
  const parts = primary.parts || [];
  const keyed = (field: Field) => field === primary || parts.includes(field);
  const visible = (field: Field) => keyed(field) || !shared || shared.includes(field.key);
  const readable = (field: Field) => keyed(field) || field.read && visible(field);
  const filled = (field: Field) => field.fallback !== undefined || field.update !== undefined;

  const field = (name: string, use: "read" | "write") => {
    const field = type.fields.get(name);

    if (!field || field.absent || !visible(field) || !readable(field) && !field.write)
      throw new RemoteError("unknown", `${type.name}.${name} isn't available to clients - it is internal, or not a stored property.`);

    if (use == "read" ? !readable(field) : !field.write)
      throw new RemoteError("denied", `${type.name}.${name} can't be ${use == "read" ? "read" : "written"}.`);

    return field;
  };

  const scalar = (field: Field, value: unknown) => {
    const ok = value === null || typeof value == "string" || typeof value == "number" || (
      !("entity" in field) && (typeof value == "boolean" || value instanceof Date || field.datatype == "json")
    );

    if (!ok)
      throw new RemoteError("malformed", `${type.name}.${field.key} can't take ${show(value)}.`);
  };

  const hidden = (name: string) => {
    const field = type.fields.get(name);
    return !!field && !field.absent && !visible(field) && filled(field) && (field.read || field.write);
  };

  const out = async (raw: Record<string, unknown>) => {
    const read = decoded && await row(type.fields, raw);
    const values: Remote.Values = {};

    for (const field of type.fields.values())
      if (!field.absent && (read || field.column in raw) && readable(field))
        values[field.key] = read ? (daylong(field) ? daily(read[field.key]) : read[field.key]) ?? null : raw[field.column];

    return values;
  };

  if (request.op == "select")
    for (const [name, op, value] of request.where) {
      const recent = type.fields.get(name);

      if ((op == "asc" || op == "desc") && recent && RECENT in recent && recent.read)
        continue;

      const target = field(name, "read");

      if (!BARE.has(op))
        for (const item of Array.isArray(value) ? value : [value])
          scalar(target, item);
    }

  if ("data" in request) {
    const data: Remote.Values = {};

    for (const name in request.data) {
      if (hidden(name))
        continue;

      if (request.op == "update" && keyed(type.fields.get(name)!))
        throw new RemoteError("invalid", `${type.name}.${name} is part of its key and can't be updated.`);

      scalar(field(name, "write"), data[name] = request.data[name]);
    }

    request.data = data;
  }

  if (request.op == "insert" && request.conflict) {
    const { on, update } = request.conflict;

    const targets = on.map(name => field(name, "read") && field(name, "write"));
    const [single] = targets;
    const composite = parts.length == on.length && parts.every(part => targets.includes(part));
    const distinct = composite || on.length == 1 && (single === primary || single.unique);

    if (!distinct)
      throw new RemoteError("invalid", `${type.name} can only upsert on its id or one unique property.`);

    request.conflict = { on, update: update && update.filter(name => !hidden(name)) };
    request.conflict.update?.forEach(name => field(name, "write"));
  }

  const key = "id" in request ? locate(type, request.id) : undefined;

  if (parts.length && "id" in request)
    for (const part of parts)
      scalar(part, (request.id as Remote.Values)[part.key]);

  const outside = () => new RemoteError("denied", `${type.name} can't take a row outside its rule.`);

  const merges = request.op == "insert" && request.conflict?.update || [];
  const takeover = merges.length ? allowed(type, "update") : [[]];
  const returned = request.op == "insert" && request.returns && request.conflict ? allowed(type, "select", true) : [[]];
  const visibly = decoded && request.op == "update" ? allowed(type, "select", true) : undefined;

  await check?.(request);

  const invalid = async <T>(run: () => T | Promise<T>) => {
    try {
      return await run();
    }
    catch (error) {
      throw new RemoteError("invalid", (error as Error).message);
    }
  };

  if ("id" in request)
    for (const part of parts.length ? parts : [primary])
      await invalid(() => part.set(parts.length ? (request.id as Remote.Values)[part.key] : request.id, true));

  if (request.op == "select")
    for (const [name, op, value] of request.where) {
      const target = type.fields.get(name);

      if (!target || target.absent)
        throw new RemoteError("failed", "Request failed.", new Error(`check added a condition on ${type.name}.${name}, which it does not have.`));

      if (!BARE.has(op) && op != "LIKE")
        for (const item of Array.isArray(value) ? value : [value])
          await invalid(() => target.set(present(item), true));
    }

  const own = (data: Remote.Values, insert?: boolean) => {
    const values: Remote.Values = {};

    for (const name in data) {
      const { update, fallback } = type.fields.get(name)!;

      if (insert ? fallback !== now && update !== now : update === undefined)
        values[name] = data[name];
    }

    return values;
  };

  const generated = (field: Field) => (
    omits(field) && (!field.primary || !!field.parts || field.increment || field.optional || field.fallback !== undefined || field.datatype == "uuid")
  );

  if (request.op == "insert")
    for (const field of type.fields.values())
      if (!field.write && !field.nullable && !generated(field))
        throw new RemoteError("denied", `${type.name} can't take an insert.`);

  const prepared = request.op == "insert"
    ? await invalid(() => type.prepare(own(request.data, true)))
    : undefined;

  const patch: Remote.Values = {};

  if (request.op == "update")
    for (const [name, value] of Object.entries(own(request.data))) {
      const target = type.fields.get(name)!;

      if (target.fixed)
        throw new RemoteError("invalid", `${name} is fixed and can't be updated.`);

      patch[target.column] = await invalid(() => target.set(value));
    }

  const values = request.op == "select" || request.op == "remove" ? {} : await row(type.fields, prepared || patch);

  const fits = ([name, op, value]: Type.Constraint) => {
    const target = type.fields.get(name)!;

    return op in NULL ? NULL[op](values[name]) : match(op, values[name], plain(target, value));
  };

  if (prepared && !rule.some(list => list.every(fits)))
    throw outside();

  const written = request.op == "update" ? Object.keys(own(request.data)) : merges;
  const names = ([name]: Type.Constraint) => written.includes(name);
  const changes = ([name]: Type.Constraint) => {
    const { fixed, primary, update } = type.fields.get(name)!;

    return written.includes(name) && !fixed && !primary && update === undefined;
  };

  /** Conditions for a row inside a rule both before and after what is written. */
  const inside = (lists: Type.Constraint[][]) => {
    const kept = lists.filter(list => list.every(item => !names(item) || fits(item)));

    if (!kept.length)
      throw new RemoteError("denied", `${type.name}.${lists[0].find(item => names(item) && !fits(item))![0]} is fixed by its rule.`);

    const rest = kept.map(list => list.filter(item => !changes(item)));
    const settled = !written.length || lists.length == 1 || rest.some(list => !list.length);

    return settled ? either(lists) : [...either(lists), ...either(rest)];
  };

  const scope = [...inside(rule), ...inside(takeover)];

  try {
    switch (request.op) {
      case "select": {
        const where = [...request.where, ...scope] as Type.Constraint[];

        if (counted)
          return await tally(type, where);

        const order = decoded || request.limit ? ordering(type, where).filter(([name]) => name == "id" || type.fields.get(name)!.read) : [];
        const limit = decoded ? Math.min(request.limit || Infinity, MOST + 1) : request.limit ?? undefined;
        const rows = await select(type, [...where, ...order], limit, request.offset ?? undefined);

        if (decoded && rows.length > MOST)
          throw new RemoteError("invalid", `${type.name} sends ${MOST} rows at most - ask for fewer.`);

        return await Promise.all(rows.map(out));
      }

      case "insert": {
        const { conflict } = request;
        const existing = conflict?.on.map(name => [name, "=", values[name]] as Type.Constraint) || [];
        const keyed = !!conflict && existing.every(([, , value]) => value != null);
        const found = async (inside: Type.Constraint[]) => (await select(type, [...existing, ...inside])).length;

        if (keyed && scope.length && await found([]) != await found(scope))
          throw outside();

        const onto = keyed ? await upsert(type, conflict!) : undefined;
        const held = !!onto?.update && scope.length > 0;

        const { around, insert } = HOOKED.get(type.connection)!;

        const merge = async () => {
          const given = own(request.data, true);
          const column = (name: string) => type.fields.get(name)!.column;
          const names = conflict!.update!.filter(name => onto!.update!.includes(column(name)));
          const data = Object.fromEntries(names.map(name => [name, given[name] ?? prepared![column(name)] ?? null]));

          const act = async () => {
            if (!await rewrite(type, [...existing, ...scope], data as any))
              throw outside();
          };

          const [before] = await select(type, existing, 1);

          await (before
            ? around("update", type.ref, act, identify(primary, before), merged(onto!, prepared!))
            : act());

          return (await select(type, existing, 1))[0];
        };

        const stored = await (held
          ? around("insert", type.ref, async () => await insert(type.ref, prepared!, true, { on: onto!.on }) ?? merge(), undefined, prepared)
          : type.connection.insert(type.ref, prepared!, request.returns, onto));

        if (!request.returns || !stored || !returned)
          return;

        const reads = either(returned);
        const [shown] = reads.length ? await select(type, [["id", "=", identify(primary, stored)], ...reads], 1) : [stored];

        return shown && await out(shown);
      }

      case "update":
      case "remove": {
        const data = request.op == "update" ? own(request.data) as any : undefined;

        if (scope.length) {
          const found = (await select(type, [["id", "=", key], ...scope], 1)).length && await guarded(type, key as Connection.Key, scope, data);

          if (!found)
            throw new RemoteError("denied", `No ${type.name} with that id is inside its rule.`);
        }
        else if (data)
          await type.update(key as any, data);
        else
          await type.delete(key as any);

        if (!data)
          return;

        const [stored] = visibly ? await select(type, [["id", "=", key], ...either(visibly)], 1) : [];

        return stored && await out(stored);
      }
    }
  }
  catch (error) {
    if (error instanceof RemoteError)
      throw error;

    if (request.op == "remove" && REFERENCED.has(error as Error))
      throw new RemoteError("referenced", `${type.name} is still referenced by other rows.`, (error as Error).cause);

    throw new RemoteError("failed", "Request failed.", error);
  }
}

const MOST = 1000;
const KINDS = new Map<unknown, string>([[String, "str"], [Number, "num"], [Boolean, "bool"], [Date, "date"], [Object, "json"]]);

function schema(type: Entity){
  const own = described(type);
  const found = reached(type);
  const related: Record<string, unknown> = {};

  for (const next of reached(type, true))
    if (next !== type && next.connection && called(found, next.name) && Object.keys(related).length < 31)
      try {
        related[next.name] = { ...described(next), at: placed(next) };
      }
      catch {}

  const order = ordering(type, []).filter(([key]) => key == "id" || type.fields.get(key)!.read);

  return { ...own, at: placed(type), related, many: lists(type), order: stepped(type, order) };
}

/** Whether orm answers for `type` - not one whose own `server` does. */
const answered = (type: Entity) => (type as unknown as typeof Type)["server"] === Type["server"];

/** `type` and each class the relations a client sees lead to - through `many()` too, unless `ones`. */
function reached(type: Entity, ones?: boolean){
  const found = new Set([type]);

  for (const next of found) {
    const { fields } = next;
    const parts = fields.get("id")!.parts || [];

    for (const field of fields.values())
      if ("entity" in field && !field.absent && (field.read || parts.includes(field)) && answered(field.entity as Entity))
        found.add(field.entity as Entity);

    if (!ones)
      for (const [, { type }] of relations(next))
        if (answered(type as Entity))
          found.add(type as Entity);
  }

  return found;
}

/** The `many()` relations this caller may read, by property - one with a condition by name only, which stays here. */
function lists(type: Entity){
  const found = reached(type);
  const many: Record<string, object> = {};

  for (const [key, relation] of relations(type)) {
    const other = relation.type as Entity;

    if (called(found, other.name) !== other)
      continue;

    try {
      allowed(other, "select");

      const by = pointer(relation, type);
      const constraints = buildConstraints(relation.where || {});
      const open = constraints.every(ordered) && [by, ...constraints.map(([key]) => key)].every(key => key == "id" || other.fields.get(key)?.read);

      many[key] = { to: other.name, at: placed(other), ...open && { by, order: constraints.map(([key, op]) => [key, op]) } };
    }
    catch {}
  }

  return Object.keys(many).length ? many : undefined;
}

/** The one class of `found` named `name` - none if two are. */
function called(found: Set<Entity>, name: unknown){
  const named = [...found].filter(type => type.name === name);

  return named.length == 1 ? named[0] : undefined;
}

/** What tells `type` from any other on a page, whichever class leads there - its connection, then its name. */
function placed(type: Entity){
  const { connection } = type;

  if (!connection)
    return;

  const bound = root(type as unknown as typeof Type) as unknown as Entity;
  const { name } = bound;
  const nth = [...connection.using].filter(other => other.name === name).indexOf(bound);

  return `${PLACE.get(connection as Connection)}/${name}${nth > 0 ? `.${nth}` : ""}${type === bound ? "" : `/${type.name}`}`;
}

function described(type: Entity){
  if (!(["select", "insert", "update", "remove"] as const).some(op => allowed(type, op, true)))
    throw new RemoteError("denied", `${type.name} can't be read.`);

  const primary = type.fields.get("id")!;
  const { parts } = primary;
  const fields: Record<string, Record<string, unknown>> = {};

  for (const field of type.fields.values())
    if (!field.absent && (field.read || field.write || field === primary || parts?.includes(field)))
      fields[field.key] = {
        type: "entity" in field ? "one" : daylong(field) ? "day" : KINDS.get(field.kind),
        to: "entity" in field ? (field.entity as Entity).name : undefined,
        at: "entity" in field ? placed(field.entity as Entity) : undefined,
        nullable: field.nullable || undefined,
        optional: field.optional || field.increment || field.fallback !== undefined || undefined,
        unique: field.unique || undefined,
        fixed: field.fixed || undefined,
        update: field.update !== undefined || undefined,
        read: field.read || field === primary || parts?.includes(field) ? undefined : false,
        write: field.write ? undefined : false
      };

  return { name: type.name, key: parts ? parts.map(part => part.key) : ["id"], fields };
}

/** An error as a caller may see it - one naming a class's `static subset` is the server's to fix. */
const hidden = (error: unknown) => UNSCOPED.has(error as Error) ? new RemoteError("failed", "Request failed.", error) : error;

async function serve(type: typeof Type, body: unknown): Promise<unknown> {
  try {
    const { of, ...rest } = Object(body) as { of?: unknown };

    if (of !== undefined) {
      const other = called(reached(type as Entity), of);

      if (!other)
        throw new RemoteError("unknown", `${type.name} has no relation to ${show(of)} it can answer for.`);

      return serve(other, rest);
    }

    const request = Object(body) === body && !Array.isArray(body) ? { ...body as object, type: type.name } : body;
    const { op, tree, args } = Object(request) as { op?: unknown; tree?: unknown; args?: unknown };

    if (op == "count") {
      const { limit, offset, ...counted } = request as Remote.Values;

      return { data: await answer(type as Entity, valid({ ...counted, op: "select" }), undefined, undefined, true, true) };
    }

    if (op == "schema" || op == "query")
      valid({ ...request as object, op: "select", where: [] });

    return {
      data: op == "schema" ? schema(type as Entity)
        : op == "query" ? await query(type as Entity, tree, args)
        : await answer(type as Entity, valid(request), undefined, undefined, true)
    };
  }
  catch (thrown) {
    const error = hidden(thrown);

    if (!(error instanceof RemoteError) || error.code == "failed")
      throw error;

    if (error.code == "denied" || error.code == "referenced")
      undo();

    return { error: { code: error.code, message: error.message } };
  }
}

function show(value: unknown){
  try {
    return JSON.stringify(value) ?? String(value);
  }
  catch {
    return String(value);
  }
}

function served(connection: Connection.Ready, key: string){
  return [...connection.using].find(type => (
    NAMED.get(type) === key && type.connection === connection
  )) as Entity | undefined;
}

const loose = (item: unknown) => !!item && typeof item == "object" && (item as { id?: unknown }).id == null;

const WRITES = { insert: "insert", update: "update", remove: "delete" } as const;

/** A rule's lists of conditions as constraints every row must match. */
const either = (lists: Type.Constraint[][]): Type.Constraint[] => lists.length > 1 ? [["", "OR", lists]] : lists[0];

/** What the rule for `op` allows - lists of conditions, a row matching all of any one. One empty list is every row. */
function allowed(type: Entity, op: Remote.Request["op"]): Type.Constraint[][];
function allowed(type: Entity, op: Remote.Request["op"], quiet: true): Type.Constraint[][] | undefined;
function allowed(type: Entity, op: Remote.Request["op"], quiet?: boolean){
  const key = op == "select" ? "read" : "write";

  if (!type["read"] && !type["write"])
    throw new RemoteError("unknown", `Type ${NAMED.get(type) ?? type.name} is not served by this connection.`);

  if (type[key] != null && typeof type[key] != "function")
    throw new RemoteError("failed", "Request failed.", new Error(`${type.name}.${key} must be a function returning a rule.`));

  const rule: unknown = key == "read" ? type["read"]?.() : type["write"]?.(WRITES[op as keyof typeof WRITES]);
  const lists = [rule].flat().map(item => conditions(type, item)).filter(list => !!list);

  if (lists.some(list => !list.length))
    return [[]];

  if (lists.length)
    return lists;

  if (quiet)
    return;

  throw op == "select"
    ? new RemoteError("denied", `${type.name} can't be read.`)
    : new RemoteError("denied", `${type.name} can't take ${op == "remove" ? "a" : "an"} ${WRITES[op]}.`);
}

/** The conditions of one filter of a rule - none for every row, `undefined` for no row. */
function conditions(type: Entity, rule: unknown){
  const open = (rule: object) => Object.values(rule).flat().some(value => (
    value === undefined || value instanceof Where && value.skip
  ));

  if (rule === true)
    return [];

  if (!rule || typeof rule == "object" && !Array.isArray(rule) && open(rule))
    return;

  const promised = typeof Object(rule).then == "function";
  const kind = Object.getPrototypeOf(Object(rule));

  if (promised || kind && kind !== Object.prototype)
    throw new RemoteError("failed", "Request failed.", new Error(`A rule for ${type.name} returned ${promised ? "a promise" : show(rule)} - return true, false, a filter or a list of them.`));

  const scope: Type.Constraint[] = [];

  for (const constraint of buildConstraints(rule as Type.Filter<any>)) {
    const field = type.fields.get(constraint[0]);

    if (!field || field.absent)
      throw new RemoteError("failed", "Request failed.", new Error(`A rule for ${type.name} names ${constraint[0]}, which it does not have.`));

    if ("entity" in field && [constraint[2]].flat().some(loose))
      throw new RemoteError("failed", "Request failed.", new Error(`A rule for ${type.name} can't match ${constraint[0]} by an object without an id - give an entity or an id.`));

    if (!ordered(constraint))
      scope.push(constraint);
  }

  return scope.length ? scope : undefined;
}

function locate(type: Entity, value: Remote.Id){
  const { parts } = type.fields.get("id")!;

  if (!parts) {
    if (typeof value != "string" && typeof value != "number")
      throw new RemoteError("malformed", `${type.name} needs an id, not ${show(value)}.`);

    return value;
  }

  if (!value || typeof value != "object" || Object.keys(value).length != parts.length || parts.some(part => !Object.hasOwn(value, part.key)))
    throw new RemoteError("malformed", `${type.name} needs an id of ${parts.map(part => part.key)}.`);

  return parts.map(part => value[part.key]);
}

function send(remote: Connection, request: Remote.Request){
  return SEND.get(remote)!(request);
}

function target(remote: Connection, table: string){
  for (const type of remote.using)
    if ((type as Entity).ref === table) {
      const key = NAMED.get(type);

      if (key === undefined)
        throw new Error(`Type ${type.name} is not bound by key, so it cannot be sent.`);

      return [key, names(type)] as const;
    }

  throw new Error(`Table ${table} is not used by this connection.`);
}

const NAMES = new WeakMap<Query.Table, ReturnType<typeof map>>();

function names(type: Query.Table){
  let names = NAMES.get(type);

  if (!names)
    NAMES.set(type, names = map(type));

  return names;
}

function map(type: Query.Table){
  const keys = new Map<string, string>();
  const columns = new Set<string>();
  const unread = new Set<string>();
  const unwritten = new Set<string>();
  const refused = new Set<string>();
  const { parts } = type.fields.get("id")!;

  for (const field of type.fields.values())
    if (!field.absent) {
      keys.set(field.column, field.key);
      columns.add(field.key);

      if (!field.read && !field.primary && !parts?.includes(field))
        unread.add(field.column);

      if (!field.write)
        unwritten.add(field.column);

      if (!field.write && field.update === undefined)
        refused.add(field.column);
    }

  const key = (column: string) => {
    const name = keys.get(column);

    if (name === undefined)
      throw new Error(`${type.name} has no column ${column}.`);

    return name;
  };

  return {
    key,
    read: (column: string) => !unread.has(column),
    write: (column: string) => !unwritten.has(column),
    refuses: (column: string) => refused.has(column),
    id: (id: Connection.Key): Remote.Id => (
      parts ? Object.fromEntries(parts.map((part, i) => [part.key, (id as unknown[])[i]])) : id as string | number
    ),
    values(data: Record<string, unknown>){
      const out: Remote.Values = {};

      for (const column in data)
        if (!unwritten.has(column))
          out[key(column)] = data[column];

      return out;
    },
    row(values: Remote.Values){
      const out: Record<string, unknown> = {};

      for (const name in values)
        if (columns.has(name))
          out[type.fields.get(name)!.column] = values[name];

      return out;
    }
  };
}

async function upsert(type: Entity, conflict: Remote.Conflict): Promise<Connection.Conflict> {
  const column = (name: string) => type.fields.get(name)!.column;
  const on = conflict.on.map(column);
  const set = await type.prepare({}, true);
  const update: string[] = [];

  for (const name of conflict.update || []) {
    const field = type.fields.get(name)!;

    if (!field.fixed && !field.primary && !on.includes(field.column) && !(field.column in set))
      update.push(field.column);
  }

  return update.length ? { on, update, set } : { on };
}

function valid(input: unknown): Remote.Request {
  const fail = (): never => {
    throw new RemoteError("malformed", "Malformed request.");
  };

  const object = (value: unknown): value is Record<string, unknown> => (
    !!value && typeof value == "object" && !Array.isArray(value)
  );

  const names = (value: unknown) => Array.isArray(value) && value.every(item => typeof item == "string");
  const count = (value: unknown) => value == null || Number.isSafeInteger(value) && (value as number) >= 0;

  if (!object(input) || typeof input.type != "string")
    return fail();

  if (input.v !== 1)
    throw new RemoteError("version", `Request version ${show(input.v)} is not supported.`);

  const request = { ...input } as Remote.Request;

  switch (request.op) {
    case "select":
      if (!Array.isArray(request.where) || request.where.length > 100 || !count(request.limit) || !count(request.offset))
        return fail();

      request.where = request.where.map(item => {
        if (!Array.isArray(item) || typeof item[0] != "string" || !OPS.has(item[1]))
          return fail();

        const [name, op, value] = item;

        if (BARE.has(op))
          return [name, op];

        if (value === undefined || (op == "IN" || op == "NOT IN") != Array.isArray(value) || Array.isArray(value) && value.length > 1000)
          return fail();

        if (op == "LIKE" && typeof value != "string")
          return fail();

        return [name, op, value];
      });

      return request;

    case "insert":
      if (!object(request.data) || request.returns !== undefined && typeof request.returns != "boolean")
        return fail();

      if (request.conflict !== undefined && (
        !object(request.conflict) || !names(request.conflict.on) || !request.conflict.on.length || request.conflict.update !== undefined && !names(request.conflict.update)
      ))
        return fail();

      return request;

    case "update":
      return object(request.data) && request.id !== undefined ? request : fail();

    case "remove":
      return request.id !== undefined ? request : fail();

    default:
      return fail();
  }
}

export { allowed, answered, MOST, Remote, RemoteError, serve };
export type { Entity };
