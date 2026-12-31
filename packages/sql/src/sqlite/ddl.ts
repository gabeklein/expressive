const QUOTED = /'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g;
const IDENTIFIER = /(["'`[])_*["'`\]]|[^\s(]+/;
const CONSTRAINT = /^\s*(CONSTRAINT|PRIMARY|UNIQUE|CHECK|FOREIGN)\b/i;

const KEPT: [name: string, pattern: RegExp][] = [
  ["CHECK", /\bCHECK\b/gi],
  ["COLLATE", /\bCOLLATE\b/gi],
  ["a generated column", /\bAS\s*\(/gi],
  ["ON CONFLICT", /\bON\s+CONFLICT\b/gi],
  ["DEFERRABLE", /(?<!\bNOT\s+)\bDEFERRABLE\b/gi],
  ["WITHOUT ROWID", /\bWITHOUT\s+ROWID\b/gi]
];

/** One column or table constraint. `flat` is `text` with quoted and nested content blanked, at the same offsets. */
export interface Part {
  text: string;
  flat: string;
}

function blank(text: string){
  return text.replace(QUOTED, found => found[0] + "_".repeat(found.length - 2) + found.slice(-1));
}

/** Split a `CREATE TABLE` statement, comments removed. `mask` is its text with quoted content blanked. */
export function parse(sql: string){
  const text = sql.replace(QUOTED, found => /^(--|\/\*)/.test(found) ? " " : found);
  const mask = blank(text);
  const columns = new Map<string, Part>();
  const constraints: Part[] = [];

  let start = mask.indexOf("(") + 1;
  let depth = 1;
  let flat = "";

  for (let i = start; depth; i++) {
    const char = mask[i];

    if (char == ")")
      depth--;

    if (!depth || depth == 1 && char == ",") {
      const part = { text: text.slice(start, i), flat };

      if (CONSTRAINT.test(flat))
        constraints.push(part);
      else
        columns.set(identifier(part), part);

      start = i + 1;
      flat = "";
    }
    else
      flat += depth > 1 ? "_" : char;

    if (char == "(")
      depth++;
  }

  return { mask, columns, constraints, strict: /\bSTRICT\b/i.test(mask.slice(start)) };
}

/** The first name in a part, unquoted. */
export function identifier({ text, flat }: Part){
  const { 0: { length }, 1: quote, index } = IDENTIFIER.exec(flat)!;
  const name = text.slice(index, index + length);

  return quote ? name.slice(1, -1).replaceAll(quote + quote, quote) : name;
}

function clauses({ text, flat }: Part, pattern: RegExp){
  return Array.from(flat.matchAll(pattern), ({ 0: { length }, index }) => text.slice(index, index + length));
}

/** A column's own `COLLATE` clause. */
export function collation(part: Part): string | undefined {
  return clauses(part, /\bCOLLATE\s*(?:["'`[]_*["'`\]]|\w+)/gi)[0];
}

/** A column's own `CHECK` clauses, named ones with their name. */
export function checks(part: Part){
  return clauses(part, /(?:\bCONSTRAINT\s+\S+\s+)?\bCHECK\s*\([^)]*\)/gi);
}

/** The column a `FOREIGN KEY` constraint is on, if one alone. */
export function foreign({ text, flat }: Part){
  const found = /\bFOREIGN\s+KEY\s*\((_+)\)/i.exec(flat);

  if (!found)
    return;

  const end = found.index + found[0].length - 1;
  const names = text.slice(end - found[1].length, end);

  return names.includes(",") ? undefined : identifier({ text: names, flat: blank(names) });
}

/** What `before` declares that `after` has less of, by name. */
export function lost(before: string, after: string){
  const [from, to] = [before, after].map(sql => parse(sql).mask);

  return KEPT
    .filter(([, pattern]) => (to.match(pattern) || []).length < (from.match(pattern) || []).length)
    .map(([name]) => name);
}
