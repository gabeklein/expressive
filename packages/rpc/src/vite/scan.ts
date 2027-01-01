import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative } from "node:path";
import { parseSync, type ESTree } from "vite";

import type { Signature } from "../call";
import { ERRORS } from "../errors";
import { packageOf, type Package } from "./entry";
import { definition } from "./surface";

export interface Sources {
  resolve(spec: string, importer: string): Promise<string | undefined>;
  read(file: string): string;
  /** Told each `package.json` and rpc-runtime file that decides whether a class is remote. */
  watch?(file: string): void;
}

export type Parent = { id: string } | { file: string; name: string };

export interface ErrorClass {
  name: string;
  parent?: Parent;
}

/** An exported class whose base its package's rpc-runtime exports: `base` is the export of specifier `from` it extends. */
export interface ClientClass {
  name: string;
  from: string;
  base: string;
  /** A remote class the same module exports, which this one extends - its client class makes this one's. */
  parent?: string;
}

export type { Signature };

export interface Scan {
  calls: string[];
  signatures: Record<string, Signature>;
  errors: ErrorClass[];
  remotes: ClientClass[];
  gate: boolean;
  problems: string[];
}

export type Value = ESTree.Node | null | undefined;
type Statement = ESTree.Program["body"][number];

export interface Module {
  file: string;
  body: Statement[];
  locals: Map<string, Value>;
  imports: Map<string, Import>;
  exports: Map<string, Value>;
  errors: string[];
}

interface Import {
  from: string;
  name: string;
  type: boolean;
}

interface Found {
  cls: ESTree.Class;
  module: Module;
  /** Reached in a linked package, where a base that can't be traced is taken for an Error. */
  linked?: boolean;
}

interface Edge {
  imported: Import;
  found?: Package;
}

type Based = ({ kind: "error"; parent?: Parent } | { kind: "model" }) & { remote?: { from: string; base: string; parent?: Parent } };
type End = Based | { kind: "plain" } | { kind: "problem"; problem: string; declared?: true };

const ROOT = "@expressive/rpc";
const LIBRARY = /^@expressive\//;
const RELATIVE = /^[./]/;
const INDEX = /^index\.[cm]?[jt]sx?$/;

const NO_GATE = "An index's default is its folder's gate - a function run before each call, or a Model subclass built for each request.";

const isFunction = (value: Value): value is ESTree.Function | ESTree.ArrowFunctionExpression =>
  value?.type === "FunctionDeclaration" || value?.type === "FunctionExpression" || value?.type === "ArrowFunctionExpression";

export const isClass = (value: Value): value is ESTree.Class =>
  value?.type === "ClassDeclaration" || value?.type === "ClassExpression";

const notAsync = (name: string) => `${name}() is not async - every call to it crosses the wire.`;

const notError = (name: string) => `${name} is a class but not an Error - only error classes reach the client.`;

export const nameOf = (node: ESTree.ModuleExportName) => (node.type === "Identifier" ? node.name : String(node.value));

/**
 * What a module under the folder gives the client. With `only`, the rest of its exports stay on the server
 * unchecked, save Error classes, which still cross; its default is a gate only if `only` names it.
 *
 * A class whose base is of a package's rpc-runtime crosses only if `only` names it.
 */
export async function scanModule(file: string, source: string, sources: Sources, owned: (file: string) => boolean, only?: ReadonlySet<string>): Promise<Scan> {
  const module = moduleOf(file, source);
  const modules = new Map([[file, module]]);
  const scan: Scan = { calls: [], signatures: {}, errors: [], remotes: [], gate: false, problems: [...module.errors] };
  const found: [ErrorClass, number][] = [];
  const remotes: [string, NonNullable<Based["remote"]>, number][] = [];

  for (const node of only ? [] : module.body) {
    const problem = unsupported(node);
    if (problem) scan.problems.push(problem);
  }

  scan.problems.push(...(await ungated(module, source, sources, owned)));

  // Re-exported, it isn't among the module's own - and is checked as it loads, being a gate only then.
  if (!module.exports.has("default") && exportsDefault(module) && (!only || only.has("default"))) await gate(scan, undefined, module, sources, owned, modules);

  for (const [name, value] of module.exports) {
    if (name === "default") {
      if (!only || only.has("default")) await gate(scan, value, module, sources, owned, modules);
      continue;
    }

    if (only && !only.has(name)) {
      const end = isClass(value) ? await endOf({ cls: value, module }, name, sources, owned, modules) : undefined;

      if (end?.kind === "error" && !end.remote) {
        found.push([{ name, ...(end.parent && { parent: end.parent }) }, value!.start]);
        scan.problems.push(...reservedFields(name, value as ESTree.Class));
      }
      else if (end?.kind === "problem" && end.declared) scan.problems.push(end.problem);
      continue;
    }

    if (!isFunction(value) && !isClass(value)) {
      scan.problems.push(`${name} is neither an async function nor an Error subclass - the client could not use it.`);
      continue;
    }

    if (!/^[A-Za-z_$][\w$]*$/.test(name)) {
      scan.problems.push(`"${name}" is not an identifier - the client stub could not export it.`);
      continue;
    }

    if (isFunction(value)) {
      if (value.generator) scan.problems.push(`${name}() is a generator - a call answers one value; return an array, or stream it from a route.`);
      else if (value.async) {
        const signature = signatureOf(name, value, scan.problems);

        if (signature !== undefined) {
          scan.calls.push(name);
          scan.signatures[name] = signature;
        }
      }
      else scan.problems.push(notAsync(name));
      continue;
    }

    const end = await endOf({ cls: value, module }, name, sources, owned, modules);

    if ("remote" in end && end.remote) remotes.push([name, end.remote, value.start]);
    else if (end.kind === "error") {
      found.push([{ name, ...(end.parent && { parent: end.parent }) }, value.start]);
      scan.problems.push(...reservedFields(name, value));
    }
    else if (end.kind === "problem") scan.problems.push(end.problem);
    else scan.problems.push(notError(name));
  }

  scan.errors = found.sort((a, b) => a[1] - b[1]).map(([error]) => error);
  scan.remotes = remotes.sort((a, b) => a[2] - b[2]).map(([name, { from, base, parent }]) => {
    const above = parent && "file" in parent && parent.file === file && remotes.some(([other]) => other === parent.name);

    return { name, from, base, ...(above && { parent: parent.name }) };
  });

  return scan;
}

const RESERVED = ["type", "detail"];

const nameOfParam = (param: ESTree.Node) => (param.type === "AssignmentPattern" ? param.left : param);

function reservedFields(name: string, { body }: ESTree.Class): string[] {
  const fields = body.body.flatMap(member => {
    if (member.type === "PropertyDefinition" && !member.static && member.key.type === "Identifier") return [member.key.name];
    if (member.type !== "MethodDefinition" || member.kind !== "constructor") return [];

    return member.value.params.flatMap(param => {
      const named = param.type === "TSParameterProperty" && nameOfParam(param.parameter);
      return named && named.type === "Identifier" ? [named.name] : [];
    });
  });
  const taken = fields.filter(field => RESERVED.includes(field));

  return taken.length ? [`${name} declares ${taken.map(field => `\`${field}\``).join(" and ")} - an error reply keeps those for its class and message; name the field otherwise.`] : [];
}

function signatureOf(name: string, { params }: ESTree.Function | ESTree.ArrowFunctionExpression, problems: string[]): Signature | undefined {
  const named = params.filter(param => !(param.type === "Identifier" && param.name === "this"));
  const names: (string | undefined)[] = named.map(param => {
    const mark = param.type === "AssignmentPattern" ? "=" : "";
    const target = param.type === "AssignmentPattern" ? param.left : param;

    if (target.type === "Identifier") return target.name + mark;
    if (target.type === "RestElement" && target.argument.type === "Identifier") return "..." + target.argument.name;

    return target.type === "ObjectPattern" ? undefined : "";
  });

  if (names.includes("")) return void problems.push(`${name}() destructures an array or rest parameter - the body keys each argument by name, so name it.`);
  if (!names.includes(undefined)) return names as string[];
  if (names.length === 1) return named[0].type === "AssignmentPattern" ? "=" : null;

  problems.push(`${name}() destructures a parameter beside others - the body keys each argument by name, so name it, or take one object.`);
}

async function gate(scan: Scan, value: Value, module: Module, sources: Sources, owned: (file: string) => boolean, modules: Map<string, Module>): Promise<void> {
  if (!INDEX.test(basename(module.file)))
    return void scan.problems.push("Only a folder's index may export a default - its gate.");

  if (isFunction(value)) return void (scan.gate = true);

  if (!value && forwarded(module, "default")) return void (scan.gate = true);

  const end = isClass(value) ? await endOf({ cls: value, module }, "default", sources, owned, modules) : undefined;

  if (end?.kind === "problem") scan.problems.push(end.problem);
  else if (end?.kind === "model") scan.gate = true;
  else scan.problems.push(NO_GATE);
}

const exportsDefault = ({ body, exports }: Module) =>
  exports.has("default") || body.some(node =>
    node.type === "ExportAllDeclaration" ? node.exportKind !== "type" && !!node.exported && nameOf(node.exported) === "default"
      : node.type === "ExportNamedDeclaration" && node.exportKind !== "type" && node.specifiers.some(spec => spec.exportKind !== "type" && nameOf(spec.exported) === "default"));

/** What is wrong with a gate's module that has none, but reads as though it does. */
async function ungated(module: Module, source: string, sources: Sources, owned: (file: string) => boolean): Promise<string[]> {
  const { file, body } = module;
  const name = basename(file);

  if (!/^(index\.|_)/.test(name) || exportsDefault(module)) return [];
  if (!source.trim()) return ["It is empty, as a file is while it's being saved, so it may have a gate - delete it for none."];

  const used = commonjs(module);

  if (used) return [`Its use of \`${used}\` reads as CommonJS exports, which gate nothing here - a gate is \`export default\`. If \`${used}\` is something else, rename it.`];

  if (body.some(node => node.type === "ExportNamedDeclaration" && node.specifiers.some(spec => nameOf(spec.exported) === "default")))
    return ["Its default is exported as a type alone, which gates nothing - drop `type` for a gate."];

  const found = await Promise.all(stars(module, "*").map(async ({ from }) => {
    // A path beside the index needs no plugin to resolve it, and is another index's own gate or none.
    const near = INDEX.test(name) && /^\.(\/|$)/.test(from) ? beside(join(dirname(file), from)) : await sources.resolve(from, file);

    if (!near || !isAbsolute(near) || (owned(near) && INDEX.test(basename(near))) || !existsSync(near)) return [];

    sources.watch?.(near);

    return !exportsDefault(moduleOf(near, sources.read(near))) ? [] : [`\`export * from "${from}"\` leaves out its default, which gates nothing here - for a gate, \`export { default } from "${from}"\`; otherwise name what the module exports.`];
  }));

  return found.flat();
}

/** What a module may export with as CommonJS, if anything - `exports` or `module` where nothing it is within declares one, or `this` in a file with no `import` or `export` but of types. */
function commonjs({ body }: Module): string | undefined {
  const script = !body.some(remains);

  const search = (node: any, own: string[], inner: boolean): string | undefined => {
    if (!node || typeof node != "object") return;

    if (Array.isArray(node)) {
      for (const each of node) {
        const found = search(each, own, inner);
        if (found) return found;
      }
      return;
    }

    const { type } = node;

    if (type === "TSExportAssignment") return "export =";
    if (type === "ThisExpression") return script && !inner ? "this" : undefined;
    if (type === "Identifier" && (node.name === "exports" || node.name === "module") && !own.includes(node.name)) return node.name;
    if (type === "ImportDeclaration" || type === "ExportAllDeclaration" || (type === "ExportNamedDeclaration" && node.source) || (type === "UnaryExpression" && node.operator === "typeof" && node.argument.type === "Identifier")) return;
    if (type === "ExportSpecifier") return search(node.local, own, inner);

    const within = [...own, ...declares(node, script)];
    const unbound = inner || type === "FunctionDeclaration" || type === "FunctionExpression" || type === "PropertyDefinition" || type === "StaticBlock";

    for (const [key, value] of Object.entries(node)) {
      if (!node.computed && !node.shorthand && (key === "key" || key === "property")) continue;

      const found = search(value, within, unbound);
      if (found) return found;
    }
  };

  return search({ type: "Program", body }, [], false);
}

/** Whether a statement is still an `import` or `export` with its types stripped. */
function remains(node: any): boolean {
  const { importKind, exportKind, declaration, specifiers } = node;

  return isModule(node) && importKind !== "type" && exportKind !== "type" && !declaration?.declare && !/^TS(Interface|TypeAlias)/.test(declaration?.type)
    && !(specifiers?.length && specifiers.every((spec: any) => spec.importKind === "type" || spec.exportKind === "type"));
}

/** Names a node declares for what is in it. A script runs in a function given `exports` and `module`, which a `var` or function there only declares again. */
function declares({ type, body, params, param, init, left, cases }: any, script: boolean): string[] {
  const statements = (cases?.flatMap((each: any) => each.consequent) ?? (Array.isArray(body) ? body : [init, left])).map((node: any) => node?.declaration ?? node);
  const declared = statements.flatMap((node: any) =>
    !node || node.declare ? []
      : node.type === "VariableDeclaration" ? (script && node.kind === "var" ? [] : node.declarations.flatMap((each: any) => bound(each.id)))
      : node.type === "ImportDeclaration" ? (node.importKind === "type" ? [] : node.specifiers.filter((spec: any) => spec.importKind !== "type").map((spec: any) => spec.local.name))
      : node.type === "ClassDeclaration" || (node.type === "FunctionDeclaration" && !script) ? bound(node.id)
      : []);

  return [...declared, ...(Array.isArray(params) ? params.flatMap(bound) : []), ...(type === "CatchClause" ? bound(param) : [])];
}

const bound = (node: any): string[] =>
  !node ? []
    : node.type === "Identifier" ? [node.name]
    : node.type === "ObjectPattern" ? node.properties.flatMap((each: any) => bound(each.value ?? each))
    : node.type === "ArrayPattern" ? node.elements.flatMap(bound)
    : bound(node.left ?? node.argument ?? node.parameter);

const beside = (path: string) => ["", ".ts", ".tsx", ".js", ".jsx", ".mts", ".mjs"].map(ext => path.replace(ext && /\.[cm]?jsx?$/, "") + ext).find(file => statSync(file, { throwIfNoEntry: false })?.isFile());

function unsupported(node: Statement): string | undefined {
  if (node.type === "ExportAllDeclaration" || (node.type === "ExportNamedDeclaration" && node.source))
    return "A server module cannot re-export from another module.";

  if (node.type !== "ExportNamedDeclaration" || node.exportKind === "type" || !node.declaration) return;

  switch (node.declaration.type) {
    case "FunctionDeclaration":
    case "ClassDeclaration":
    case "VariableDeclaration":
    case "TSInterfaceDeclaration":
    case "TSTypeAliasDeclaration":
      return;
    default:
      return "A server module exports async functions and Error subclasses only.";
  }
}

async function endOf(start: Found, name: string, sources: Sources, owned: (file: string) => boolean, modules: Map<string, Module>): Promise<End> {
  const chain: Found[] = [];
  const names: string[] = [];
  let parent: Parent | undefined;
  let linked = false;
  let at = start;

  const stuck = (end: End): End => (linked && end.kind === "problem" ? { kind: "error", parent } : end);

  for (;;) {
    const { cls, module } = at;
    const base = cls.superClass;
    const owner = cls.id?.name ?? "default";
    const loop = chain.findIndex(found => found.module.file === module.file && found.cls.start === cls.start);

    if (loop >= 0) return { kind: "problem", problem: cycle(names.slice(loop)) };
    chain.push(at);
    names.push(name);

    if (!base) return { kind: "plain" };
    if (base.type !== "Identifier") return stuck({ kind: "problem", problem: `${owner} extends an expression - name its base class.` });

    const local = module.locals.get(base.name);
    const imported = module.imports.get(base.name);
    let next: Found;

    if (isClass(local)) next = { cls: local, module };
    else if (!imported || imported.type) return stuck(globalEnd(owner, base.name, parent));
    else {
      const from = await trace(imported, module.file, sources, modules);

      if (from && "cls" in from) next = from;
      else {
        const rpc = from?.imported !== imported || LIBRARY.test(imported.from) ? await rpcError(imported, module.file, sources, modules) : undefined;

        if (rpc) return { kind: "error", parent: parent ?? { id: `http:${rpc}` } };
        if (from) return LIBRARY.test(from.imported.from) ? edgeOf({ kind: "model" }, from, parent) : edgeOf({ kind: "error", parent }, from, parent);

        const missing = RELATIVE.test(imported.from) && !(await sources.resolve(imported.from, module.file));

        return stuck({ kind: "problem", problem: missing ? `${owner} extends ${base.name} from "${imported.from}", which does not resolve.` : `${owner} extends ${base.name}, which "${imported.from}" does not export as a class.` });
      }
    }

    linked ||= !!next.linked;
    parent ??= parentOf(next, owned);
    name = base.name;
    at = next;
  }
}

async function trace(imported: Import, importer: string, sources: Sources, modules: Map<string, Module>, seen = new Set<string>()): Promise<Found | Edge | undefined> {
  const { from, name } = imported;
  const direct = RELATIVE.test(from);
  const found = direct || from === ROOT ? undefined : await find(from, importer, sources);
  const file = found?.target || found?.unread || LIBRARY.test(from) ? undefined : await sources.resolve(from, importer);
  const inside = direct || (file && isAbsolute(file) && !/[\\/]node_modules[\\/]/.test(file) && existsSync(file));

  if (!inside) return { imported, found };
  if (!file || seen.has(`${file}#${name}`)) return;
  seen.add(`${file}#${name}`);

  sources.watch?.(file);

  const module = readModule(file, sources, modules);
  const value = module.exports.get(name);
  const linked = !!found && relative(dirname(found.file), importer).startsWith("..");
  const edge = linked ? { imported, found } : undefined;

  if (isClass(value)) return { cls: value, module, linked };

  const named = forwarded(module, name);

  if (named) {
    const next = await trace(named, file, sources, modules, seen);
    return next && linked ? { ...next, linked } : next ?? edge;
  }
  if (module.exports.has(name)) return edge;

  for (const star of stars(module, name)) {
    const next = await trace(star, file, sources, modules, seen);

    if (next && ("cls" in next || await exported(next.imported, file, sources))) return linked ? { ...next, linked } : next;
  }

  return edge;
}

function forwarded(module: Module, name: string): Import | undefined {
  const value = (local: string) => {
    const imported = module.imports.get(local);
    return imported?.type ? undefined : imported;
  };

  for (const node of module.body) {
    if (node.type === "ExportDefaultDeclaration" && name === "default" && node.declaration.type === "Identifier") return value(node.declaration.name);
    if (node.type !== "ExportNamedDeclaration" || node.exportKind === "type") continue;

    for (const spec of node.specifiers)
      if (spec.exportKind !== "type" && nameOf(spec.exported) === name) {
        const local = nameOf(spec.local);
        return node.source ? { from: node.source.value, name: local, type: false } : value(local);
      }
  }
}

function stars({ body }: Module, name: string): Import[] {
  if (name === "default") return [];

  return body.flatMap(node => (node.type === "ExportAllDeclaration" && node.exportKind !== "type" && !node.exported ? [{ from: node.source.value, name, type: false }] : []));
}

async function exported({ from, name }: Import, importer: string, sources: Sources): Promise<boolean> {
  const file = await sources.resolve(from, importer);
  return !!file && isAbsolute(file) && !!(await definition(file, name, sources));
}

async function find(spec: string, importer: string, sources: Sources): Promise<Package | undefined> {
  const installed = packageOf(spec, importer);
  const file = installed ? undefined : await sources.resolve(spec, importer);
  const found = installed ?? (file ? packageOf(spec, importer, file) : undefined);

  if (found) sources.watch?.(found.file);
  if (found?.remote) sources.watch?.(found.remote);

  return found;
}

function edgeOf(end: Based, { imported: { name: base }, found }: Edge, parent?: Parent): End {
  const refuse = (problem: string): End => ({ kind: "problem", problem, declared: true });

  if (found?.unread) return refuse(`${found.name}'s rpc-runtime names no file a client build loads - give it a browser, module, import or default target.`);
  if (!found?.target) return end;

  const { name: pkg, target, remote } = found;

  if (!remote) return refuse(`${pkg} names ${JSON.stringify(target)} as its rpc-runtime - an export target starts with "./" and stays inside the package.`);

  const entry = parsed(remote);

  if (!entry) return refuse(`${pkg}'s rpc-runtime ${target} is missing.`);
  if (!entry.body.some(isModule)) return refuse(`${pkg}'s rpc-runtime must be an ES module.`);

  return provides(remote, base) === false ? end : { ...end, remote: { from: found.spec, base, parent } };
}

const isModule = (node: Statement) => /^(Import|Export)/.test(node.type);

function parsed(file: string): Module | undefined {
  try {
    return moduleOf(file, readFileSync(file, "utf8"));
  } catch {
    return;
  }
}

function provides(file: string, name: string, seen = new Set<string>()): boolean | undefined {
  const { body = [], exports } = parsed(file) ?? {};
  let unknown = !body.some(isModule);

  if (exports?.has(name)) return true;

  seen.add(file);

  for (const node of body) {
    if ((node.type !== "ExportNamedDeclaration" && node.type !== "ExportAllDeclaration") || node.exportKind === "type" || !node.source) continue;

    if (node.type === "ExportNamedDeclaration") {
      if (node.specifiers.some(spec => spec.exportKind !== "type" && nameOf(spec.exported) === name)) return true;
      continue;
    }

    if (node.exported) {
      if (nameOf(node.exported) === name) return true;
      continue;
    }

    const next = join(dirname(file), node.source.value);
    const found = !node.source.value.startsWith(".") ? undefined : seen.has(next) ? false : provides(next, name, seen);

    if (found) return true;

    unknown ||= found === undefined;
  }

  return unknown ? undefined : false;
}

function readModule(file: string, sources: Sources, modules: Map<string, Module>): Module {
  let module = modules.get(file);
  if (!module) modules.set(file, module = moduleOf(file, sources.read(file)));
  return module;
}

async function rpcError(imported: Import, importer: string, sources: Sources, modules: Map<string, Module>, seen = new Set<string>()): Promise<string | undefined> {
  if (imported.from === ROOT) return `http:${imported.name}` in ERRORS ? imported.name : undefined;

  const file = await sources.resolve(imported.from, importer);
  if (!file || !isAbsolute(file) || seen.has(`${file}#${imported.name}`)) return;
  seen.add(`${file}#${imported.name}`);

  const module = readModule(file, sources, modules);

  const next = forwarded(module, imported.name);

  if (next) return rpcError(next, file, sources, modules, seen);

  for (const star of stars(module, imported.name)) {
    const found = await rpcError(star, file, sources, modules, seen);
    if (found) return found;
  }
}

function cycle([first, ...rest]: string[]): string {
  return `${first} extends ${[...rest, first].join(", which extends ")} - a class cannot extend itself.`;
}

function globalEnd(owner: string, name: string, parent?: Parent): End {
  const Global = (globalThis as Record<string, unknown>)[name];

  if (typeof Global != "function") return { kind: "problem", problem: `${owner} extends ${name}, which is neither declared nor imported.` };

  return Global === Error || Global.prototype instanceof Error ? { kind: "error", parent } : { kind: "plain" };
}

function parentOf({ cls, module }: Found, owned: (file: string) => boolean): Parent | undefined {
  const name = [...module.exports].find(([name, value]) => value === cls && name !== "default")?.[0];

  if (name && owned(module.file)) return { file: module.file, name };
}

export function moduleOf(file: string, source: string): Module {
  const { program, errors } = parseSync(file, source);
  const locals = new Map<string, Value>();
  const imports = new Map<string, Import>();
  const exports = new Map<string, Value>();

  for (const node of program.body) {
    const decl = node.type === "ExportNamedDeclaration" || node.type === "ExportDefaultDeclaration" ? node.declaration : node;

    if ((decl?.type === "FunctionDeclaration" || decl?.type === "ClassDeclaration") && decl.id) locals.set(decl.id.name, decl);

    if (decl?.type === "VariableDeclaration")
      for (const { id, init } of decl.declarations) if (id.type === "Identifier") locals.set(id.name, init);

    if (node.type === "ImportDeclaration")
      for (const spec of node.specifiers) {
        if (spec.type === "ImportNamespaceSpecifier") continue;

        const named = spec.type === "ImportSpecifier";
        const type = node.importKind === "type" || (named && spec.importKind === "type");

        imports.set(spec.local.name, { from: node.source.value, name: named ? nameOf(spec.imported) : "default", type });
      }
  }

  for (const node of program.body) for (const [name, value] of exportsOf(node, locals)) exports.set(name, value);

  return { file, body: program.body, locals, imports, exports, errors: errors.map(error => error.message) };
}

function exportsOf(node: Statement, locals: Map<string, Value>): [string, Value][] {
  if (node.type === "ExportDefaultDeclaration") {
    const { declaration } = node;
    return [["default", declaration.type === "Identifier" ? locals.get(declaration.name) : (declaration as Value)]];
  }

  if (node.type !== "ExportNamedDeclaration" || node.exportKind === "type" || node.source) return [];

  const { declaration } = node;

  if (!declaration)
    return node.specifiers.filter(spec => spec.exportKind !== "type").map(spec => [nameOf(spec.exported), locals.get(nameOf(spec.local))]);

  switch (declaration.type) {
    case "FunctionDeclaration":
    case "ClassDeclaration":
      return [[declaration.id!.name, declaration]];
    case "VariableDeclaration":
      return declaration.declarations.map(({ id, init }) => [id.type === "Identifier" ? id.name : "A destructured export", init]);
    default:
      return [];
  }
}
