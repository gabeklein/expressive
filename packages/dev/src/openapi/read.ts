import * as rpc from "@expressive/rpc";
import type ts from "typescript";

import type { Compiler, Tag } from "./compiler";

/** What a reply carries: a type as JSON, text, or a media type with its schema left open. */
export type Content = { type: ts.Type } | { media: string; text?: boolean };

/** A schema library's schema, by where its module keeps it. */
export interface Source {
  file: string;
  name: string;
  path: string[];
}

export interface Reply {
  /** `2XX` for one of several, `default` for any. */
  status: string;
  content?: Content;
}

/** What the code of one handler or gate says of its requests and replies. */
export interface Facts {
  text: string;
  tags: Tag[];
  /** Params declared on `this`. */
  params: Map<string, ts.Type>;
  body?: { content: Content; source?: Source };
  query: Map<string, { many: boolean }>;
  replies: Reply[];
  /** Error statuses, each with what is thrown with it. */
  errors: Map<number, Set<string>>;
  /** What was left open. */
  open: Set<string>;
}

const RAW = ["ArrayBuffer", "SharedArrayBuffer", "DataView", "Buffer", "Blob", "File", "FormData", "URLSearchParams", "ReadableStream"];
const BODIES: Record<string, string> = { json: "application/json", formData: "multipart/form-data" };
const READS = ["json", "text", "formData", "arrayBuffer", "bytes", "blob", "body"];
const QUERY = ["get", "getAll", "has"];

const ERRORS = rpc as unknown as Record<string, new (message: string) => rpc.HttpError>;

const known = (name: string) => (ERRORS[name]?.prototype instanceof rpc.HttpError ? new ERRORS[name]("").status : undefined);

/** Reads what `symbol`, a module's handler or gate, does with a request - through the project's own functions it calls. */
export function read(ts: Compiler, symbol: ts.Symbol, gate: boolean): Facts {
  const { checker, is, TypeFlags, SymbolFlags } = ts;
  const facts: Facts = { text: ts.text(symbol), tags: ts.tags(symbol), params: new Map(), query: new Map(), replies: [], errors: new Map(), open: new Set() };
  const seen = new Set<string>();

  const resolved = (node: ts.Node) => {
    const found = is.isShorthandPropertyAssignment(node.parent) ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node);

    return found && found.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(found) : found;
  };

  const declaredAt = (node: ts.Node): ts.Node | undefined => ts.declarations(resolved(node))[0];

  const awaited = (type: ts.Type) => checker.getAwaitedType(type) ?? type;

  /** The expression, out of parentheses, casts and `await`. */
  const bare = (node: ts.Node): ts.Node =>
    is.isParenthesizedExpression(node) || is.isAwaitExpression(node) || is.isAsExpression(node) || is.isNonNullExpression(node) || is.isSatisfiesExpression(node) ? bare(node.expression) : node;

  /** What a variable was set to where it is declared. */
  const initial = (node: ts.Node): ts.Node | undefined => {
    const declared = is.isIdentifier(node) ? declaredAt(node) : undefined;

    return declared && is.isVariableDeclaration(declared) ? declared.initializer : undefined;
  };

  const isCurrent = (node: ts.Node) => {
    const type = checker.getTypeAtLocation(node);

    return type.getSymbol()?.name === "Current" && !!checker.getPropertyOfType(type, "send");
  };

  /** The path from `Current` to what an expression reads - `["url", "searchParams"]` - `undefined` for anything else. */
  const origin = (given: ts.Node): string[] | undefined => {
    const node = bare(given);

    if (is.isPropertyAccessExpression(node)) {
      const above = origin(node.expression);
      return above && [...above, node.name.text];
    }

    if (is.isNewExpression(node)) return node.expression.getText() === "URL" && node.arguments?.length && origin(node.arguments[0])?.join() === "request,url" ? ["url"] : undefined;
    if (isCurrent(node)) return [];
    if (!is.isIdentifier(node)) return;

    const declared = declaredAt(node);

    return declared && from(declared);
  };

  const from = (declared: ts.Node): string[] | undefined => {
    if (is.isVariableDeclaration(declared)) return declared.initializer && origin(declared.initializer);
    if (!is.isBindingElement(declared)) return;

    const above = from(declared.parent.parent);

    return above && [...above, (declared.propertyName ?? declared.name).getText()];
  };

  /** The functions an expression comes to, and what wraps them. */
  const body = (node: ts.Node): ts.Node => {
    if (is.isExportAssignment(node)) return body(node.expression);
    if (is.isVariableDeclaration(node) && node.initializer) return body(node.initializer);
    if (is.isIdentifier(node)) {
      const declared = declaredAt(node);

      return declared ? body(declared) : node;
    }

    return bare(node);
  };

  const follow = (node: ts.Node | undefined, caught: boolean) => {
    const file = node?.getSourceFile();

    if (!file || file.isDeclarationFile || file.fileName.includes("/node_modules/")) return;

    const key = `${caught}:${file.fileName}:${node!.getStart()}`;

    if (seen.has(key)) return;

    seen.add(key);
    walk(node!, caught);
  };

  const fail = (status: number | undefined, message = "") => {
    if (!status) return;
    if (!facts.errors.has(status)) facts.errors.set(status, new Set());
    if (message) facts.errors.get(status)!.add(message);
  };

  /** The status of an `HttpError` class: its own, else its base's - `undefined` for another class, and for one whose declaration doesn't give it. */
  const statusOf = (symbol: ts.Symbol | undefined): number | undefined => {
    const declared = symbol && ts.declarations(symbol).find(is.isClassLike);

    if (!declared) return;
    if (symbol.name === "HttpError") return 500;

    const base = declared.heritageClauses?.find(({ types }) => types.length)?.types[0].expression;
    const above = base && statusOf(resolved(base));
    const own = declared.members.find(member => member.name?.getText() === "status");

    if (!above || !own) return above;
    if (is.isPropertyDeclaration(own) && own.initializer && is.isNumericLiteral(own.initializer)) return Number(own.initializer.text);

    return declared.getSourceFile().isDeclarationFile ? known(symbol.name) : undefined;
  };

  const thrown = (given: ts.Node) => {
    const node = bare(given);

    if (is.isConditionalExpression(node)) {
      thrown(node.whenTrue);
      thrown(node.whenFalse);
    } else if (is.isNewExpression(node)) {
      const symbol = resolved(node.expression);
      const [first, second] = node.arguments ?? [];

      if (symbol?.name === "Redirect") fail(second ? numbers(second)[0] : 302);
      else fail(statusOf(symbol), first && is.isStringLiteralLike(first) ? first.text : "");
    } else for (const type of ts.members(checker.getTypeAtLocation(node))) fail(statusOf(type.getSymbol()));
  };

  const documented = (tags: Tag[], at: ts.Node) => {
    for (const { name, text } of tags) {
      const [, type, why] = (name === "throws" && /^\{?([\w$]+)\}?\s*(?:-\s*)?([^]*)$/.exec(text)) || [];

      if (type) fail(known(type) ?? statusOf(checker.getSymbolsInScope(at, SymbolFlags.Class | SymbolFlags.Alias).map(symbol => (symbol.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol)).find(symbol => symbol.name === type)), why.trim());
    }
  };

  /** The numbers an expression is typed as - none where it is any. */
  const numbers = (node: ts.Node) => ts.members(is.isShorthandPropertyAssignment(node.parent) ? checker.getTypeOfSymbol(resolved(node)!) : checker.getTypeAtLocation(node)).map(type => (type.flags & TypeFlags.NumberLiteral ? Number(ts.literal(type)) : NaN));

  const given = (object: ts.Node | undefined, name: string): ts.Node | undefined => {
    const found = object && is.isObjectLiteralExpression(object) ? object.properties.find(property => property.name?.getText().replace(/^["']|["']$/g, "").toLowerCase() === name) : undefined;

    return found && is.isPropertyAssignment(found) ? found.initializer : found?.name;
  };

  const reply = (status: string | number, content?: Content) => facts.replies.push({ status: `${status}`, content });

  const unknown = (what: string, status = "default") => {
    facts.open.add(what);
    reply(status);
  };

  /** Replies with `status` and a value of `type`, as the server sends it. */
  const sends = (type: ts.Type, status: string | number | undefined) => {
    const json: ts.Type[] = [];
    const members = ts.members(type);

    for (const member of members) {
      const { flags } = member;
      const name = member.getSymbol()?.name ?? "";

      if (flags & (TypeFlags.Undefined | TypeFlags.Void)) reply(status ?? 204);
      else if (flags & (TypeFlags.Any | TypeFlags.Unknown)) unknown("a reply of no known type", status === undefined ? "2XX" : `${status}`);
      else if (flags & TypeFlags.Never) continue;
      else if (flags & TypeFlags.StringLike) reply(status ?? 200, { media: "text/plain", text: true });
      else if (member.getCallSignatures().length) unknown("a fetch handler's reply");
      else if (RAW.includes(name) || /^(Big)?(Uint|Int|Float)\d+(Clamped)?Array$/.test(name) || checker.getPropertiesOfType(member).some(({ name }) => name.startsWith("__@asyncIterator"))) reply(status ?? 200, { media: "*/*" });
      else json.push(member);
    }

    if (!json.length) return;
    if (json.length === members.length) return void reply(status ?? 200, { type });
    if (members.every(({ flags }, i) => json.includes(members[i]) || flags & TypeFlags.Undefined) && !json.some(({ flags }) => flags & TypeFlags.Null)) return void reply(status ?? 200, { type: checker.getNonNullableType(type) });

    for (const member of json) reply(status ?? 200, { type: member });
  };

  const isResponse = (type: ts.Type) => type.getSymbol()?.name === "Response";

  /** What a `Response` an expression comes to says of itself. */
  const responds = (at: ts.Node): void => {
    const node = bare(at);

    if (is.isConditionalExpression(node)) return responds(node.whenTrue), responds(node.whenFalse);
    if (is.isBinaryExpression(node)) return responds(node.left), responds(node.right);

    if (!ts.members(awaited(checker.getTypeAtLocation(at))).some(isResponse)) return;

    const value = initial(node);

    if (value) return responds(value);
    if (is.isCallExpression(node) && origin(node.expression)?.join() === "next") return;

    const made = is.isNewExpression(node) ? node.expression.getText() : is.isCallExpression(node) ? node.expression.getText() : "";
    const [first, init] = (is.isNewExpression(node) || is.isCallExpression(node) ? node.arguments : undefined) ?? [];

    if (made === "Response.redirect") return each(init ? numbers(init) : [302], status => reply(status));

    const status = given(init, "status");
    const statuses = status ? numbers(status) : init && !is.isObjectLiteralExpression(init) ? [NaN] : [200];

    if (made === "Response.json") return each(statuses, status => reply(status, { type: checker.getTypeAtLocation(first) }));
    if (made !== "Response" || !is.isNewExpression(node)) return unknown("a Response it didn't make itself");

    const header = given(given(init, "headers"), "content-type");
    const media = header && is.isStringLiteralLike(header) ? header.text.split(";")[0].trim() : undefined;
    const text = !!first && ts.members(checker.getTypeAtLocation(first)).every(({ flags }) => flags & TypeFlags.StringLike);
    const empty = !first || !!(checker.getTypeAtLocation(first).flags & (TypeFlags.Null | TypeFlags.Undefined));

    each(statuses, status => reply(status, empty ? undefined : { media: media ?? (text && !header ? "text/plain" : "*/*"), text: text && !media?.endsWith("json") }));
  };

  const each = (statuses: number[], run: (status: number) => void) => {
    for (const status of statuses)
      if (Number.isNaN(status)) unknown("a status decided as it runs");
      else run(status);
  };

  const sent = (args: readonly ts.Expression[]) => {
    const coded = args.length > 0 && ts.members(checker.getTypeAtLocation(args[0])).every(({ flags }) => flags & TypeFlags.NumberLike);
    const value = coded ? args[1] : args[0];
    const type = value && checker.getTypeAtLocation(value);

    if (type && ts.members(type).some(isResponse)) return responds(value);

    each(coded ? numbers(args[0]) : [value ? 200 : 204], status => (type ? sends(type, status) : reply(status)));
  };

  const standard = (node: ts.Node) => {
    const type = checker.getTypeAtLocation(node);
    const symbol = checker.getPropertyOfType(type, "~standard");

    return symbol && checker.getTypeOfSymbol(symbol);
  };

  /** The library schema a check runs its argument through: `User.parse`, or a function passing its first argument to one. */
  const schemaOf = (check: ts.Node): ts.Node | undefined => {
    if (is.isPropertyAccessExpression(check)) return standard(check.expression) ? check.expression : undefined;

    const fn = body(check);

    if (!(is.isArrowFunction(fn) || is.isFunctionExpression(fn) || is.isFunctionDeclaration(fn)) || !fn.parameters.length) return;

    const param = resolved(fn.parameters[0].name);
    const found = new Set<ts.Node>();

    const look = (node: ts.Node) => {
      if (is.isCallExpression(node) && node.arguments.some(arg => is.isIdentifier(arg) && resolved(arg) === param))
        for (const at of [...(is.isPropertyAccessExpression(node.expression) ? [node.expression.expression] : []), ...node.arguments]) if (standard(at)) found.add(at);

      node.forEachChild(look);
    };

    fn.forEachChild(look);

    return found.size === 1 ? [...found][0] : undefined;
  };

  /** Where a schema is kept, for one in a module's own constant which can give JSON Schema. */
  const sourceOf = (at: ts.Node): Source | undefined => {
    const path: string[] = [];
    let node = at;

    for (; is.isPropertyAccessExpression(node); node = node.expression) path.unshift(node.name.text);

    const declared = is.isIdentifier(node) ? declaredAt(node) : undefined;

    if (!declared || !is.isVariableDeclaration(declared) || !is.isSourceFile(declared.parent.parent.parent) || !is.isIdentifier(declared.name) || !checker.getPropertyOfType(standard(at)!, "jsonSchema")) return;

    return { file: declared.getSourceFile().fileName, name: declared.name.text, path };
  };

  const reads = (call: ts.CallExpression) => {
    const [check] = call.arguments;
    const schema = check && schemaOf(check);

    if (schema) {
      const types = checker.getPropertyOfType(standard(schema)!, "types");
      const input = types && checker.getPropertyOfType(checker.getNonNullableType(checker.getTypeOfSymbol(types)), "input");

      if (input) return { content: { type: checker.getTypeOfSymbol(input) }, source: sourceOf(schema) };
    }

    let at: ts.Node = call;

    while (is.isParenthesizedExpression(at.parent) || is.isAwaitExpression(at.parent) || (!check && is.isAsExpression(at.parent))) at = at.parent;

    return { content: { type: awaited(checker.getTypeAtLocation(at)) } };
  };

  const calls = (node: ts.CallExpression, caught: boolean) => {
    const path = origin(node.expression) ?? [];
    const [name, method, reader] = path;
    const [arg] = node.arguments;

    if (path.length === 1 && (name === "json" || name === "text")) {
      if (!caught) {
        if (name === "json") fail(400, "The body isn't JSON, or not as described.");
        fail(413, "The body is over 1 MB.");
      }

      facts.body ??= name === "json" ? reads(node) : { content: { media: "text/plain", text: true } };
    }

    if (path.length === 1 && name === "send") sent(node.arguments);

    if (path.length === 3 && method === "searchParams" && QUERY.includes(reader) && arg)
      if (is.isStringLiteralLike(arg)) facts.query.set(arg.text, { many: reader === "getAll" || !!facts.query.get(arg.text)?.many });
      else facts.open.add("a query param named as it runs");
  };

  const walk = (node: ts.Node, caught: boolean): void => {
    if (is.isTryStatement(node)) {
      const { tryBlock, catchClause, finallyBlock } = node;

      walk(tryBlock, caught || (!!catchClause && !rethrows(catchClause)));
      if (catchClause) walk(catchClause, caught);
      if (finallyBlock) walk(finallyBlock, caught);
      return;
    }

    if (is.isThrowStatement(node) && !caught) thrown(node.expression);

    if (is.isPropertyAccessExpression(node) && READS.includes(node.name.text) && origin(node)?.[0] === "request") {
      facts.body ??= { content: { media: BODIES[node.name.text] ?? "*/*" } };
      facts.open.add("a body read from the request itself");
    }

    if (is.isCallExpression(node)) calls(node, caught);

    if (is.isCallExpression(node) || is.isNewExpression(node)) {
      const signature = checker.getResolvedSignature(node);
      const declared = signature && ts.declaration(signature);
      const named = is.isPropertyAccessExpression(node.expression) ? node.expression : undefined;

      if (declared) follow(declared, caught);

      if (!caught && is.isCallExpression(node) && !origin(node.expression)) {
        const symbol = resolved(named?.name ?? node.expression);

        if (symbol) documented(ts.tags(symbol), node);
      }

      const made = is.isNewExpression(node) ? node.expression : named?.name.text === "new" ? named.expression : undefined;
      const type = made && resolved(made);

      for (const part of ts.declarations(type))
        if (is.isClassLike(part)) for (const member of part.members) if (is.isPropertyDeclaration(member) || is.isConstructorDeclaration(member) || member.name?.getText() === "new") follow(member, caught);
    }

    node.forEachChild(child => walk(child, caught));
  };

  /** Whether a `catch` throws what it caught on, at least sometimes. */
  const rethrows = ({ variableDeclaration, block }: ts.CatchClause) => {
    const name = variableDeclaration?.name.getText();
    let found = false;

    const look = (node: ts.Node) => {
      if (is.isThrowStatement(node) && node.expression.getText() === name) found = true;
      node.forEachChild(look);
    };

    look(block);
    return found;
  };

  const [declared] = ts.declarations(symbol);
  const fn = body(declared);

  const params = (fn as ts.FunctionLikeDeclaration).parameters;
  const self = params?.find(({ name }) => name.getText() === "this");

  if (self) for (const param of checker.getPropertiesOfType(checker.getTypeAtLocation(self))) facts.params.set(param.name, checker.getTypeOfSymbol(param));

  follow(fn, false);
  documented(facts.tags, fn);

  const [signature] = checker.getTypeOfSymbol(symbol).getCallSignatures();

  if (!signature) {
    unknown("a handler of no known type");
    return facts;
  }

  const type = awaited(signature.getReturnType());
  const members = ts.members(type);
  const decided = facts.replies.length > 0;

  if (members.some(isResponse)) {
    const outer = is.isArrowFunction(fn) && !is.isBlock(fn.body) ? [fn.body] : returns(ts, fn);

    if (outer.length) outer.forEach(responds);
    else unknown("a Response it didn't make itself");
  }

  const rest = members.filter(type => !isResponse(type));
  const silent = decided && rest.every(({ flags }) => flags & (TypeFlags.Void | TypeFlags.Undefined));

  if (!gate && !silent)
    if (rest.length === members.length) sends(type, undefined);
    else for (const type of rest) sends(type, undefined);

  if (gate && members.some(member => member.getCallSignatures().length)) unknown("a fetch handler's reply");

  return facts;
}

/** What a function returns, but not the functions in it. */
function returns({ is }: Compiler, fn: ts.Node): ts.Node[] {
  const found: ts.Node[] = [];

  const look = (node: ts.Node) => {
    if (is.isFunctionLike(node)) return;
    if (is.isReturnStatement(node) && node.expression) found.push(node.expression);

    node.forEachChild(look);
  };

  fn.forEachChild(look);

  return found;
}
