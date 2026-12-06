import { extname } from "node:path";
import { init, parse } from "es-module-lexer";
import { parseAst, transformWithOxc } from "vite";
import { moduleOf, type Value } from "@expressive/rpc/vite";

import { declared } from "./params";
import { ROUTE_EXT, type ExportScanner } from "./routes";

/**
 * Route modules a Vite plugin adds under `app/`, declared as `api.expressive.routes`.
 *
 * `compile` gives the module as JavaScript for reading its exports, with the `label` and `meta` its `Route` gets.
 */
export interface RouteSource {
  extensions: string[];
  compile(source: string, path: string): Compiled | Promise<Compiled>;
}

type Compiled = string | { code: string; label?: string; meta?: Record<string, unknown> };

export function routeScanner(plugins: readonly { api?: any }[], base: ExportScanner = scanExports): ExportScanner {
  const sources = new Map<string, RouteSource>();

  for (const plugin of plugins) {
    const source: RouteSource | undefined = plugin.api?.expressive?.routes;
    if (source) for (const ext of source.extensions) sources.set(ext, source);
  }

  const scan: ExportScanner = async (code, path) => {
    const source = sources.get(extname(path));
    if (!source) return base(code, path);

    const compiled = await source.compile(code, path);
    const { code: js, ...about } = typeof compiled == "string" ? { code: compiled } : compiled;
    const scanned = await base(js, path + ".js");

    const label = [...scanned.exports].includes("label") ? scanned.label : about.label;

    return { ...scanned, label, meta: about.meta, content: true };
  };

  return Object.assign(scan, { extensions: new Set([...ROUTE_EXT, ...sources.keys()]) });
}

export const scanExports: ExportScanner = async (source, path) => {
  const { code } = await transformWithOxc(source, path, { jsx: { runtime: "automatic" } });

  await init;

  const entries = parse(code)[1];
  const value = moduleOf(path, source).exports.get("default");
  const classDefault = entries.some(entry => entry.n === "default") ? kindOf(value) : false;
  const modelDefault = (value?.type === "ClassDeclaration" || value?.type === "ClassExpression") && value.superClass?.type === "Identifier" && value.superClass.name === "Model";
  const routeParameter = !!value && "params" in value && Array.isArray(value.params) && value.params[0]?.type === "Identifier" && value.params[0].name === "route";

  const label = labelOf(code, entries.find(entry => entry.n === "label")?.ln);
  const dropsChildren = isFunction(value) && ignores(value as Node);

  const params = declared(path, path, source)?.keys;

  return { exports: entries.map(entry => entry.n), classDefault, modelDefault, label, routeParameter, dropsChildren, ...(params && { params }) };
};

type Node = { type: string; [key: string]: any };

function* walk(value: unknown, parent?: Node): Generator<[Node, Node | undefined]> {
  if (Array.isArray(value)) {
    for (const item of value) yield* walk(item, parent);
    return;
  }

  if (!value || typeof value != "object") return;

  const node = value as Node;

  yield [node, parent];

  for (const key in node) yield* walk(node[key], node);
}

const CHILDREN = /^(children|arguments)$/;

const mentions = (body: unknown) => {
  for (const [node] of walk(body)) {
    if (node.type === "Identifier" && CHILDREN.test(node.name)) return true;
    if (node.type === "Literal" && node.value === "children") return true;
  }

  return false;
};

function ignores({ params: [first], body }: Node): boolean {
  const param = first?.type === "AssignmentPattern" ? first.left : first;

  if (mentions(body)) return false;
  if (!param) return true;
  if (param.type === "ObjectPattern") return !param.properties.some((prop: Node) => prop.type === "RestElement" || mentions(prop.key));
  if (param.type !== "Identifier") return false;

  for (const [node, parent] of walk(body))
    if (node.type === "Identifier" && node.name === param.name && !(parent?.type === "MemberExpression" && parent.object === node && !parent.computed))
      return false;

  return true;
}

function kindOf(value: Value): boolean | undefined {
  if (value?.type === "ClassDeclaration" || value?.type === "ClassExpression") return true;
  if (isFunction(value)) return false;
}

function labelOf(code: string, local: string | undefined): string | undefined {
  if (!local) return;

  for (const node of parseAst(code).body) {
    const decl = node.type === "ExportNamedDeclaration" ? node.declaration : node;
    if (decl?.type !== "VariableDeclaration" || decl.kind !== "const") continue;

    for (const { id, init } of decl.declarations)
      if (id.type === "Identifier" && id.name === local)
        return init!.type === "Literal" && typeof init!.value == "string" ? init!.value : undefined;
  }
}

const isFunction = (value: Value): boolean =>
  value?.type === "FunctionDeclaration" || value?.type === "FunctionExpression" || value?.type === "ArrowFunctionExpression";
