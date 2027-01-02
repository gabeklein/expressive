import type ts from "typescript";

import type { Compiler } from "./compiler";

export type Schema = Record<string, unknown>;

const SIMPLE = /^\w+(\[\])?$/;

/** JSON Schema of types as `JSON.stringify` writes them, named ones kept in `components`. */
export class Schemas {
  components: Record<string, Schema> = {
    Error: { type: "object", properties: { message: { type: "string" } }, required: ["message"] },
  };

  /** Types JSON can't carry, whose schema is left open. */
  lost = new Set<string>();

  private names = new Map<ts.Type, string>();
  private within: ts.Type[] = [];

  constructor(private ts: Compiler) {}

  /** A type's schema, `{}` where it can't be known - `undefined` for one JSON leaves out. */
  of(type: ts.Type): Schema | undefined {
    const known = this.names.get(type);

    if (known) return ref(known);
    if (this.within.includes(type)) return {};

    const named = this.nameOf(type);
    const name = named && this.take(named.text);

    if (name) this.names.set(type, name);

    this.within.push(type);

    const schema = this.make(type);

    this.within.pop();

    if (!name) return schema;

    if (!schema || !Object.keys(schema).length) {
      delete this.components[name];
      this.names.delete(type);
      return schema;
    }

    this.components[name] = { ...schema, ...this.described(named.symbol) };
    return ref(name);
  }

  /** One schema for any of `types`. */
  any(types: readonly ts.Type[]): Schema | undefined {
    const { TypeFlags } = this.ts;
    const values: unknown[] = [];
    const found: Schema[] = [];

    for (const type of types) {
      if (type.flags & (TypeFlags.StringLiteral | TypeFlags.NumberLiteral | TypeFlags.BooleanLiteral)) values.push(this.ts.literal(type));
      else {
        const schema = this.of(type);
        if (schema) found.push(schema);
      }
    }

    if (values.includes(true) && values.includes(false)) {
      values.splice(0, values.length, ...values.filter(value => typeof value != "boolean"));
      found.push({ type: "boolean" });
    }

    if (values.length) found.unshift(valued(values.sort()));

    return either(found);
  }

  /** Keep a schema library's own schema as component `name`, its `$defs` beside it. */
  adopt(name: string, { $schema: _, $defs = {}, ...schema }: Schema): Schema {
    const own = this.take(name);
    const defs = new Map(Object.keys($defs as object).map(key => [key, this.take(`${own}_${key}`)]));

    const moved = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(moved);
      if (typeof value != "object" || value === null) return value;

      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === "$ref" && typeof item == "string" ? target(item) : moved(item)]));
    };

    const target = (path: string) => {
      if (!path.startsWith("#")) return path;

      const [, , key, ...rest] = path.startsWith("#/$defs/") ? path.split("/") : [];

      return key ? [ref(defs.get(key)!).$ref, ...rest].join("/") : ref(own).$ref + path.slice(1);
    };

    for (const [key, to] of defs) this.components[to] = moved(($defs as Record<string, Schema>)[key]) as Schema;

    this.components[own] = moved(schema) as Schema;
    return ref(own);
  }

  /** What JSDoc says of a symbol. */
  described(symbol: ts.Symbol): Schema {
    const description = this.ts.text(symbol);

    return { ...(description && { description }), ...(this.ts.tags(symbol).some(({ name }) => name === "deprecated") && { deprecated: true }) };
  }

  private take(name: string): string {
    const safe = name.replace(/\[\]/g, "List").replace(/[^\w.-]+/g, "_");
    let free = safe;

    for (let n = 2; free in this.components; n++) free = safe + n;

    this.components[free] = {};
    return free;
  }

  private nameOf(type: ts.Type): { text: string; symbol: ts.Symbol } | undefined {
    const { ts } = this;
    const { Class, Interface, Enum } = ts.SymbolFlags;
    const alias = ts.alias(type);
    const symbol = alias?.symbol ?? type.getSymbol();

    if (!symbol || ts.builtin(symbol) || !(alias || symbol.flags & (Class | Interface | Enum))) return;

    const args = (alias?.args ?? ts.args(type)).map(arg => ts.checker.typeToString(arg));

    if (args.every(arg => SIMPLE.test(arg))) return { text: [symbol.name, ...args].join("_"), symbol };
  }

  private make(type: ts.Type): Schema | undefined {
    const { ts } = this;
    const { flags } = type;
    const { TypeFlags: Flag } = ts;

    if (flags & (Flag.Undefined | Flag.Void | Flag.Never | Flag.ESSymbolLike)) return;
    if (flags & Flag.Union) return this.union(type);
    if (flags & (Flag.StringLiteral | Flag.NumberLiteral | Flag.BooleanLiteral)) return valued([ts.literal(type)]);
    if (flags & Flag.StringLike) return { type: "string" };
    if (flags & Flag.NumberLike) return { type: "number" };
    if (flags & Flag.Null) return { type: "null" };
    if (flags & Flag.BigIntLike) return this.lose(type);
    if (flags & Flag.Object) return this.object(type);
    if (!(flags & Flag.Intersection)) return {};

    const primitive = ts.members(type).find(({ flags }) => flags & (Flag.StringLike | Flag.NumberLike | Flag.BooleanLike));

    return primitive ? this.of(primitive) : this.object(type);
  }

  /** A union, without `undefined` - as the type it then is, which may have a name. */
  private union(type: ts.Type): Schema | undefined {
    const { ts } = this;
    const members = ts.members(type);
    const has = (flag: ts.TypeFlags) => members.some(({ flags }) => flags & flag);

    if (!has(ts.TypeFlags.Undefined) || has(ts.TypeFlags.Null)) return this.any(members);

    return this.of(ts.checker.getNonNullableType(type));
  }

  private object(type: ts.Type): Schema | undefined {
    const { ts } = this;
    const { checker } = ts;
    const symbol = type.getSymbol();
    const builtin = !!symbol && ts.builtin(symbol);

    if (checker.isArrayType(type)) {
      const [item] = ts.args(type);
      const items = this.of(item);

      return { type: "array", ...(items && { items }) };
    }

    if (checker.isTupleType(type)) return this.tuple(type);
    if (builtin && symbol.name === "Date") return { type: "string", format: "date-time" };

    const [json] = this.signatures(type, "toJSON");

    if (json) return this.of(json.getReturnType());
    if (type.getCallSignatures().length || type.getConstructSignatures().length) return;
    if (symbol && (symbol.flags & ts.SymbolFlags.Class || (builtin && symbol.flags & ts.SymbolFlags.Interface))) return this.lose(type);

    return this.fields(type);
  }

  private fields(type: ts.Type): Schema {
    const { ts } = this;
    const { checker, SymbolFlags, TypeFlags } = ts;
    const properties: Record<string, Schema> = {};
    const required: string[] = [];

    for (const symbol of checker.getPropertiesOfType(type)) {
      if (symbol.name.startsWith("__@")) continue;

      const value = checker.getTypeOfSymbol(symbol);
      const schema = this.of(value);

      if (!schema) continue;

      properties[symbol.name] = { ...schema, ...this.described(symbol) };

      if (!(symbol.flags & SymbolFlags.Optional) && !ts.members(value).some(({ flags }) => flags & TypeFlags.Undefined)) required.push(symbol.name);
    }

    const index = checker.getIndexInfosOfType(type).find(({ keyType }) => keyType.flags & (TypeFlags.String | TypeFlags.Number));
    const rest = index && this.of(ts.indexed(index));
    const any = !index && !Object.keys(properties).length;

    return any ? {} : { type: "object", ...(Object.keys(properties).length && { properties }), ...(required.length && { required }), ...(rest && { additionalProperties: rest }) };
  }

  private tuple(type: ts.Type): Schema {
    const { ElementFlags } = this.ts;
    const args = this.ts.args(type);
    const flags = this.ts.elements(type);
    const fixed = flags.findIndex(flag => flag & ElementFlags.Variable);
    const many = fixed < 0 ? args : args.slice(0, fixed);
    const last = fixed < 0 ? false : flags.length === fixed + 1 ? this.of(args[fixed]) : undefined;

    return {
      type: "array",
      ...(many.length && { prefixItems: many.map(item => this.of(item) ?? {}) }),
      ...(last !== undefined && { items: last }),
      minItems: flags.filter(flag => flag & ElementFlags.Required).length,
    };
  }

  private signatures(type: ts.Type, name: string) {
    const symbol = this.ts.checker.getPropertyOfType(type, name);

    return symbol ? this.ts.checker.getTypeOfSymbol(symbol).getCallSignatures() : [];
  }

  private lose(type: ts.Type): Schema {
    this.lost.add(this.ts.checker.typeToString(type));
    return {};
  }
}

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const valued = (values: unknown[]): Schema => {
  const types = [...new Set(values.map(value => typeof value))];

  return { type: types.length > 1 ? types : types[0], ...(values.length > 1 ? { enum: values } : { const: values[0] }) };
};

/** One schema for any of `found` - in an order of its own, as TypeScript's changes with unrelated code. */
export function either(found: Schema[]): Schema | undefined {
  const each = [...new Map(found.map(schema => [JSON.stringify(schema), schema] as const)).entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, schema]) => schema);

  if (each.length < 2) return each[0];
  if (each.some(schema => !Object.keys(schema).length)) return {};
  if (each.every(schema => typeof schema.type == "string" && Object.keys(schema).length === 1)) return { type: each.map(({ type }) => type) };

  return { anyOf: each };
}
