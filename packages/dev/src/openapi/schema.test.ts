import { describe, expect, it } from "vitest";

import { described } from "../../test.setup";

const route = (type: string) => `import type { T } from "../types"; export const GET = (): ${type} => null!;`;

describe.each(["typescript", "typescript-7"])("schemas read with %s", { timeout: 30_000 }, compiler => {
  const schemas = async (types: string) => {
    const { document, open } = await described({ "types.ts": types, "api/(t).ts": route("T") }, compiler);
    const { Error: _, ...rest } = (document as any).components.schemas;

    return { ...rest, open, reply: (document as any).paths["/api/t"].get.responses[200].content["application/json"].schema };
  };

  it("will describe values as JSON writes them", async () => {
    const { T, open } = await schemas(`
      /** All of them. */
      export interface T {
        text: string;
        count: number;
        on: boolean;
        none: null;
        one: "a";
        two: 2;
        yes: true;
        any: any;
        kind: \`x-\${string}\`;
        id: string & { brand: 1 };
        both: { a: string } & { b: number };
        when: Date;
        own: { toJSON(): number };
        list: string[];
        fixed: readonly [string, number?];
        open: [string, ...number[]];
        tail: [...string[], number];
        odd: [undefined];
        never: never[];
        record: Record<string, number>;
        ruled: { [key: string]: string; a: "x" };
        blank: {};
        thing: object;
        generic: Array<{ a: 1 }>;
        [Symbol.iterator]: string;
        run(): void;
        make: new () => object;
        gone: undefined;
      }
    `);

    expect(T.description).toBe("All of them.");
    expect(T.properties).toEqual({
      text: { type: "string" },
      count: { type: "number" },
      on: { type: "boolean" },
      none: { type: "null" },
      one: { type: "string", const: "a" },
      two: { type: "number", const: 2 },
      yes: { type: "boolean", const: true },
      any: {},
      kind: { type: "string" },
      id: { type: "string" },
      both: { type: "object", properties: { a: { type: "string" }, b: { type: "number" } }, required: ["a", "b"] },
      when: { type: "string", format: "date-time" },
      own: { type: "number" },
      list: { type: "array", items: { type: "string" } },
      fixed: { type: "array", prefixItems: [{ type: "string" }, { type: "number" }], items: false, minItems: 1 },
      open: { type: "array", prefixItems: [{ type: "string" }], items: { type: "number" }, minItems: 1 },
      tail: { type: "array", minItems: 1 },
      odd: { type: "array", prefixItems: [{}], items: false, minItems: 1 },
      never: { type: "array" },
      record: { type: "object", additionalProperties: { type: "number" } },
      ruled: { type: "object", properties: { a: { type: "string", const: "x" } }, required: ["a"], additionalProperties: { type: "string" } },
      blank: {},
      thing: {},
      generic: { type: "array", items: { type: "object", properties: { a: { type: "number", const: 1 } }, required: ["a"] } },
    });
    expect(T.required).toEqual(Object.keys(T.properties));
    expect(open).toEqual([]);
  });

  it("will describe unions, leaving out undefined", async () => {
    const { T, Size, Level } = await schemas(`
      export type Size = "small" | "large";
      export enum Level { Low = 1, High }
      export interface T {
        size?: Size;
        either: Size | undefined;
        nullable: Size | null | undefined;
        text: string | null;
        mixed: "a" | 1;
        flag: boolean | "auto";
        maybe: string | any;
        level: Level;
        shape: { a: 1 } | { b: 2 };
        same: Date | { toJSON(): string };
        loose: {} | { a: 1 };
        /** @deprecated Use size. */
        old: string;
      }
    `);

    expect(Size).toEqual({ type: "string", enum: ["large", "small"] });
    expect(Level).toEqual({ type: "number", enum: [1, 2] });
    expect(T.required).toEqual(["text", "mixed", "flag", "maybe", "level", "shape", "same", "loose", "old"]);
    expect(T.properties).toEqual({
      size: { $ref: "#/components/schemas/Size" },
      either: { $ref: "#/components/schemas/Size" },
      nullable: { anyOf: [{ type: "null" }, { type: "string", enum: ["large", "small"] }] },
      text: { type: ["null", "string"] },
      mixed: { type: ["number", "string"], enum: [1, "a"] },
      flag: { anyOf: [{ type: "boolean" }, { type: "string", const: "auto" }] },
      maybe: {},
      level: { $ref: "#/components/schemas/Level" },
      shape: { anyOf: [{ type: "object", properties: { a: { type: "number", const: 1 } }, required: ["a"] }, { type: "object", properties: { b: { type: "number", const: 2 } }, required: ["b"] }] },
      same: { anyOf: [{ type: "string", format: "date-time" }, { type: "string" }] },
      loose: {},
      old: { type: "string", deprecated: true },
    });
  });

  it("will name types once, with their arguments, and end where one holds itself", async () => {
    const found = await schemas(`
      namespace other { export interface Row { no: 1 } }
      type Other = other.Row;
      export interface Row { id: string; next?: Row }
      export type Page<Item> = { items: Item[]; after?: Page<Item> };
      type Nested = { a: { self: Nested["a"] } };
      export interface T {
        row: Row;
        rows: Row[];
        other: Other;
        page: Page<Row>;
        lists: Page<Row[]>;
        inline: Page<{ a: 1 }>;
        nested: { a: Nested["a"] };
        empty: Empty;
      }
      interface Empty {}
    `);

    expect(Object.keys(found).filter(name => !/^(open|reply)$/.test(name)).sort()).toEqual(["Page_Row", "Page_RowList", "Row", "Row2", "T"]);
    expect(found.Row.properties.next).toEqual({ $ref: "#/components/schemas/Row" });
    expect(found.Page_Row).toEqual({ type: "object", properties: { items: { type: "array", items: { $ref: "#/components/schemas/Row" } }, after: { $ref: "#/components/schemas/Page_Row" } }, required: ["items"] });
    expect(found.T.properties).toMatchObject({
      other: { $ref: "#/components/schemas/Row2" },
      inline: { properties: { after: {} } },
      nested: { properties: { a: { properties: { self: {} } } } },
      empty: {},
    });
  });

  it("will leave open and list what JSON can't carry", async () => {
    const { T, open } = await schemas(`
      export class Row { id = "" }
      export interface T { map: Map<string, number>; big: bigint; row: Row; seen: Set<Row> }
    `);

    expect(T.properties).toEqual({ map: {}, big: {}, row: {}, seen: {} });
    expect(open).toEqual(["Map<string, number>", "bigint", "Row", "Set<Row>"].map(type => `${type}: a type JSON can't carry`));
  });
});
