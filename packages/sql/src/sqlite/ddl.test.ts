import { describe, expect, it } from 'vitest';

import { checks, collation, foreign, lost, parse } from './ddl';

describe("parse", () => {
  it("will split columns and constraints", () => {
    const { columns, constraints, strict } = parse(`CREATE TABLE "a (b" (
      "x ""y""" TEXT DEFAULT 'it''s, (fine)', -- a comment, with (
      [z w] NUMERIC(10, 2) /* CHECK (no) */,
      \`check\` INTEGER,
      CONSTRAINT one UNIQUE (a, b), CHECK (a > (b))
    ) WITHOUT ROWID, STRICT`);

    expect(Array.from(columns, ([name, { text }]) => [name, text.trim()])).toEqual([
      ['x "y"', `"x ""y""" TEXT DEFAULT 'it''s, (fine)'`],
      ["z w", "[z w] NUMERIC(10, 2)"],
      ["check", "`check` INTEGER"]
    ]);
    expect(constraints.map(({ text }) => text.trim())).toEqual(["CONSTRAINT one UNIQUE (a, b)", "CHECK (a > (b))"]);
    expect(strict).toBe(true);
  })

  it("will read a column's own clauses", () => {
    const part = parse(`CREATE TABLE a (b TEXT CHECK (b COLLATE RTRIM <> ')') collate "no case" CONSTRAINT "c d" CHECK (b > '')) `).columns.get("b")!;

    expect(collation(part)).toBe('collate "no case"');
    expect(checks(part)).toEqual(["CHECK (b COLLATE RTRIM <> ')')", `CONSTRAINT "c d" CHECK (b > '')`]);
  })

  it("will name a foreign key's column if one alone", () => {
    const { constraints } = parse(`CREATE TABLE a (b, FOREIGN KEY ( "b c" ) REFERENCES d (e), FOREIGN KEY (b, c) REFERENCES d (e, f), CHECK (b))`);

    expect(constraints.map(foreign)).toEqual(["b c", undefined, undefined]);
  })
})

describe("lost", () => {
  it("will name what is declared less often", () => {
    const from = "CREATE TABLE a (b TEXT COLLATE NOCASE CHECK (b) UNIQUE ON CONFLICT IGNORE, c AS (b), CHECK (c))";

    expect(lost(from, from)).toEqual([]);
    expect(lost(from, "CREATE TABLE a (b TEXT DEFAULT 'CHECK COLLATE AS (', CHECK (b))")).toEqual([
      "CHECK", "COLLATE", "a generated column", "ON CONFLICT"
    ]);
  })
})
