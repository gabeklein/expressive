import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import type ts from "typescript";

type Flags = Pick<typeof ts, "TypeFlags" | "SymbolFlags" | "ElementFlags">;

type Is = Pick<typeof ts, { [K in keyof typeof ts]: K extends `is${string}` ? K : never }[keyof typeof ts]>;

export type Tag = { name: string; text: string };

/** A TypeScript program, the same over TypeScript 5's API and 7's. */
export interface Compiler extends Flags {
  is: Is;
  checker: ts.TypeChecker;
  source(file: string): ts.SourceFile | undefined;
  /** Whether a symbol is TypeScript's own, as `Map` and `Response` are. */
  builtin(symbol: ts.Symbol): boolean;
  declarations(symbol: ts.Symbol | undefined): ts.Node[];
  declaration(signature: ts.Signature): ts.Node | undefined;
  /** A union's or intersection's types, else the type alone. */
  members(type: ts.Type): readonly ts.Type[];
  alias(type: ts.Type): { symbol: ts.Symbol; args: readonly ts.Type[] } | undefined;
  literal(type: ts.Type): unknown;
  elements(type: ts.Type): readonly ts.ElementFlags[];
  /** A generic type's arguments, none for another. */
  args(type: ts.Type): readonly ts.Type[];
  /** An index signature's value. */
  indexed(info: ts.IndexInfo): ts.Type;
  text(symbol: ts.Symbol): string;
  tags(symbol: ts.Symbol): Tag[];
  close(): void;
}

const DEFAULTS = { target: 99, module: 99, moduleResolution: 100 };

const MISSING = "The OpenAPI document is read from types, which needs TypeScript - npm install -D typescript.";

/** A program of `files` with the project's own TypeScript, under its tsconfig.json. */
export async function compile(root: string, files: string[]): Promise<Compiler> {
  const require = createRequire(join(root, "package.json"));
  const config = [join(root, "tsconfig.json")].find(file => existsSync(file));

  const load = (id: string) => {
    try {
      return import(pathToFileURL(require.resolve(id)).href);
    } catch {}
  };

  const found = await load("typescript");

  if (!found) throw new Error(MISSING);
  if (found.default.createProgram) return classic(found.default, files, config);

  if (process.versions.bun) throw new Error(`TypeScript ${found.default.version} can't be read from under Bun - run expressive with node, or install 5 or 6.`);

  const [api, is] = await Promise.all([load("typescript/sync"), load("typescript/ast/is")]);

  if (!api || !is) throw new Error(`TypeScript ${found.default.version} can't be read from - install 7.1 or later, or 5 or 6.`);

  return native(api, is, files, config);
}

/** The program's own options over the project's - declarations it includes come along, as one may extend a module's types. */
const options = (given: object = DEFAULTS) => ({ ...given, allowJs: true, noEmit: true, skipLibCheck: true, strictNullChecks: true, strictFunctionTypes: true, composite: false, incremental: false });

const roots = (files: string[], included: readonly string[] = []) => [...files, ...included.filter(file => file.endsWith(".d.ts"))];

function classic(ts: typeof import("typescript"), files: string[], config?: string): Compiler {
  const parsed = config ? ts.parseJsonConfigFileContent(ts.readConfigFile(config, ts.sys.readFile).config, ts.sys, dirname(config)) : undefined;
  const program = ts.createProgram(roots(files, parsed?.fileNames), options(parsed?.options));
  const checker = program.getTypeChecker();
  const declarations = (symbol?: ts.Symbol) => symbol?.declarations ?? [];

  return {
    ...ts,
    is: ts,
    checker,
    source: file => program.getSourceFile(file),
    builtin: symbol => declarations(symbol).some(node => program.isSourceFileDefaultLibrary(node.getSourceFile())),
    declarations,
    declaration: signature => signature.declaration,
    members: type => (type.isUnionOrIntersection() ? type.types : [type]),
    alias: type => type.aliasSymbol && { symbol: type.aliasSymbol, args: type.aliasTypeArguments ?? [] },
    literal: type => (type.flags & ts.TypeFlags.BooleanLiteral ? checker.typeToString(type) === "true" : (type as ts.LiteralType).value),
    elements: type => ((type as ts.TypeReference).target as ts.TupleType).elementFlags,
    args: type => ((type as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference ? checker.getTypeArguments(type as ts.TypeReference) : []),
    indexed: info => info.type,
    text: symbol => ts.displayPartsToString(symbol.getDocumentationComment(checker)),
    tags: symbol => symbol.getJsDocTags(checker).map(({ name, text }) => ({ name, text: ts.displayPartsToString(text) })),
    close() {},
  };
}

function native(api: typeof import("typescript-7/sync"), is: Is, files: string[], config?: string): Compiler {
  type Native = typeof import("typescript-7/sync");
  type Type = import("typescript-7/sync").Type;
  type Symbol = import("typescript-7/sync").Symbol;

  const { API, TypeFlags, SymbolFlags, ElementFlags } = api as Native;
  const server = new API();
  const parsed = config ? server.parseConfigFile(config) : undefined;
  const program = server.createProgram(roots(files, parsed?.fileNames), options(parsed?.options));
  const { checker } = program.getProject();
  const nodes = (symbol?: Symbol) => symbol?.declarations.map(handle => handle.resolve()!) ?? [];

  return {
    TypeFlags,
    SymbolFlags,
    ElementFlags,
    is: {
      ...is,
      isClassLike: (node: ts.Node) => is.isClassDeclaration(node) || is.isClassExpression(node),
      isStringLiteralLike: (node: ts.Node) => is.isStringLiteral(node) || is.isNoSubstitutionTemplateLiteral(node),
    },
    checker,
    source: (file: string) => program.getSourceFile(file),
    builtin: (symbol: Symbol) => nodes(symbol).some(node => program.isSourceFileDefaultLibrary(node.getSourceFile())),
    declarations: nodes,
    declaration: (signature: import("typescript-7/sync").Signature) => signature.declaration?.resolve(),
    members: (type: Type) => (type.isUnionType() || type.isIntersectionType() ? type.getTypes() : [type]),
    alias(type: Type) {
      const symbol = type.getAliasSymbol();
      return symbol && { symbol, args: type.getAliasTypeArguments() };
    },
    literal: (type: Type) => (type as import("typescript-7/sync").LiteralType).value,
    elements: (type: Type) => (type as import("typescript-7/sync").TupleTypeReference).getTarget().elementFlags,
    args: (type: Type) => (type.isTypeReference() ? checker.getTypeArguments(type) : []),
    indexed: (info: import("typescript-7/sync").IndexInfo) => info.valueType,
    text: (symbol: Symbol) => checker.getDocumentationCommentOfSymbol(symbol),
    tags: (symbol: Symbol) => checker.getJsDocTagsOfSymbol(symbol).map(({ name, text = "" }) => ({ name, text })),
    close: () => server.close(),
  } as unknown as Compiler;
}
