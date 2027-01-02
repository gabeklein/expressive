import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { STATUS_CODES } from "node:http";
import { runnerImport, type UserConfig } from "vite";

import { VERBS } from "../server/api";
import type { ApiFile } from "../vite/api";
import { compile, type Compiler, type Tag } from "./compiler";
import { read, type Content, type Facts, type Source } from "./read";
import { either, Schemas, type Schema } from "./schema";

export interface Described {
  document: Record<string, unknown>;
  /** What was left open or out, a line each. */
  open: string[];
}

interface Options {
  prefix: string;
  routes: ApiFile[];
  /** How the project's Vite config resolves imports, for the modules schemas are in. */
  resolve?: UserConfig["resolve"];
}

interface Operation {
  route: ApiFile;
  verb: string;
  facts: Facts;
  gates: Facts[];
}

const ERROR = { "application/json": { schema: { $ref: "#/components/schemas/Error" } } };

const SECURITY = "@security takes bearer, basic, header <name>, cookie <name> or query <name>";

/** The OpenAPI document of `routes`, read from the project's code. */
export async function describe(root: string, { prefix, routes, resolve }: Options): Promise<Described> {
  const served = routes.filter(({ kind }) => kind !== "call");
  const ts = await compile(root, served.map(({ file }) => file));

  try {
    return await assemble(ts, root, prefix, served, resolve);
  } finally {
    ts.close();
  }
}

async function assemble(ts: Compiler, root: string, prefix: string, routes: ApiFile[], resolve: UserConfig["resolve"]): Promise<Described> {
  const schemas = new Schemas(ts);
  const open: string[] = [];
  const securitySchemes: Record<string, Schema> = {};
  const paths: Record<string, Schema> = {};
  const operations: Operation[] = [];
  const gates = new Map<ApiFile, Facts>();

  for (const route of routes) {
    const gate = route.kind === "gate" && exported(ts, route).get("default");

    if (gate) gates.set(route, read(ts, gate, true));
  }

  for (const route of routes) {
    if (route.kind !== "route") continue;

    const above = [...gates].filter(([gate]) => gate.path.every((part, i) => part === route.path[i])).map(([, facts]) => facts);

    if (above.some(({ tags }) => internal(tags))) continue;

    const path = pathOf(prefix, route);

    const exports = exported(ts, route);

    for (const verb of ["default", ...VERBS]) {
      const symbol = exports.get(verb);

      if (!symbol || internal(ts.tags(symbol))) continue;

      paths[path] ??= {};

      if (verb === "default") {
        paths[path].description = ts.text(symbol) || "Answers every method here and below. Not described.";
        open.push(`${path}: a default answers every method, so it has no operations`);
      } else operations.push({ route, verb, facts: read(ts, symbol, false), gates: above });
    }
  }

  const adopted = await adopt(root, schemas, operations.flatMap(({ facts }) => facts.body?.source ?? []), open, resolve);

  const contentOf = (content: Content | undefined) => {
    if (!content) return;
    if (!("type" in content)) return { [content.media]: content.text ? { schema: { type: "string" } } : {} };

    const schema = schemas.of(content.type) ?? {};

    return { "application/json": Object.keys(schema).length ? { schema } : {} };
  };

  for (const { route, verb, facts, gates } of operations) {
    const at = `${verb} ${pathOf(prefix, route)}`;
    const layers = [...gates, facts];
    const security = Object.assign({}, ...layers.flatMap(({ tags }) => tags.filter(({ name }) => name === "security").map(({ text }) => secured(text, securitySchemes, route.name))));
    const [summary, ...rest] = facts.text.split(/\n\s*\n/);
    const source = facts.body?.source;
    const body = facts.body && ((source && adopted.get(keyOf(source))) ? { "application/json": { schema: adopted.get(keyOf(source)) } } : contentOf(facts.body.content));

    const parameters = [
      ...route.path.filter(part => part === "*" || part.startsWith(":")).map(part => {
        const name = part === "*" ? route.rest! : part.slice(1);
        const type = facts.params.get(name);
        const schema = type && part !== "*" ? schemas.of(type) : undefined;
        const description = part === "*" ? "The rest of the path, one segment or more. OpenAPI can state one." : undefined;

        return { name, in: "path", required: true, ...(description && { description }), schema: schema?.type === "string" ? schema : { type: "string" } };
      }),
      ...[...new Map(layers.flatMap(({ query }) => [...query]))].map(([name, { many }]) => ({ name, in: "query", schema: many ? { type: "array", items: { type: "string" } } : { type: "string" } })),
    ];

    const left = new Set(layers.flatMap(({ open }) => [...open]));

    if (route.rest) left.add("a rest param, which OpenAPI can state one segment of");

    paths[pathOf(prefix, route)][verb.toLowerCase()] = {
      ...(summary && { summary: summary.replace(/\s*\n\s*/g, " ") }),
      ...(rest.length && { description: rest.join("\n\n") }),
      ...(facts.tags.some(({ name }) => name === "deprecated") && { deprecated: true }),
      ...(Object.keys(security).length && { security: [security] }),
      ...(parameters.length && { parameters }),
      ...(body && { requestBody: { content: body } }),
      responses: responsesOf(layers, contentOf),
    };

    for (const what of left) open.push(`${at}: ${what}`);
  }

  for (const type of schemas.lost) open.push(`${type}: a type JSON can't carry`);

  const { name = basename(root), version = "0.0.0", description } = manifest(root);

  return {
    document: {
      openapi: "3.1.0",
      info: { title: name, version, ...(description && { description }) },
      paths,
      components: { schemas: schemas.components, ...(Object.keys(securitySchemes).length && { securitySchemes }) },
    },
    open,
  };
}

const internal = (tags: Tag[]) => tags.some(({ name }) => name === "internal");

const pathOf = (prefix: string, { path, rest }: ApiFile) => [prefix, ...path.map(part => (part === "*" ? `{${rest}}` : part.replace(/^:(.*)/, "{$1}")))].join("/");

const manifest = (root: string): { name?: string; version?: string; description?: string } => {
  const file = join(root, "package.json");

  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
};

/** A module's exports, each where it is declared. */
function exported(ts: Compiler, { file }: ApiFile) {
  const source = ts.source(file)!;
  const module = ts.checker.getSymbolAtLocation(source);

  return new Map((module ? ts.checker.getExportsOfModule(module) : []).map(symbol => [symbol.name, symbol.flags & ts.SymbolFlags.Alias ? ts.checker.getAliasedSymbol(symbol) : symbol]));
}

function responsesOf(layers: Facts[], contentOf: (content?: Content) => Record<string, { schema?: Schema }> | undefined) {
  const found: Record<string, { description: string; content?: Record<string, { schema?: Schema }> }> = {};

  for (const { status, content } of layers.flatMap(({ replies }) => replies)) {
    if (status === "default") continue;

    const known = (found[status] ??= { description: STATUS_CODES[status] ?? (status === "2XX" ? "Success. Not described." : "") });

    for (const [media, { schema }] of Object.entries(contentOf(content) ?? {})) {
      const had = known.content?.[media];
      const both = had ? had.schema && schema && either([had.schema, schema]) : schema;

      known.content = { ...known.content, [media]: both && Object.keys(both).length ? { schema: both } : {} };
    }
  }

  const errors = new Map<number, Set<string>>();

  for (const facts of layers) for (const [status, messages] of facts.errors) errors.set(status, new Set([...(errors.get(status) ?? []), ...messages]));

  for (const [status, messages] of [...errors].sort(([a], [b]) => a - b)) {
    const had = found[status];
    const description = [...messages].join(" ") || STATUS_CODES[status] || "";
    const json = had?.content?.["application/json"];
    const schema = json ? json.schema && either([json.schema, ERROR["application/json"].schema]) : ERROR["application/json"].schema;

    found[status] = { description, content: { ...had?.content, "application/json": schema ? { schema } : {} } };
  }

  const open = layers.some(({ replies }) => replies.some(({ status }) => status === "default"));

  return { ...found, default: open ? { description: "Any other reply. Not described." } : { description: "Any other error.", content: ERROR } };
}

/** The requirement a `@security` tag states, its scheme kept in `schemes`. */
function secured(text: string, schemes: Record<string, Schema>, file: string): Record<string, string[]> {
  const [kind, name] = text.trim().split(/\s+/);
  const http = kind === "bearer" || kind === "basic";

  if (!http && !(name && ["header", "cookie", "query"].includes(kind))) throw new Error(`${file}: ${SECURITY}, not "${text}".`);

  const key = http ? kind : `${kind}.${name.replace(/[^\w.-]/g, "_")}`;

  schemes[key] = http ? { type: "http", scheme: kind } : { type: "apiKey", in: kind, name };

  return { [key]: [] };
}

const keyOf = ({ file, name, path }: Source) => [file, name, ...path].join("#");

const EXPOSED = "__openapi_";

/** JSON Schema from each of `sources`, by running its module - none for one that fails, left to its types. */
async function adopt(root: string, schemas: Schemas, sources: Source[], open: string[], resolve: UserConfig["resolve"]): Promise<Map<string, Schema>> {
  const found = new Map<string, Schema>();

  for (const source of new Map(sources.map(source => [keyOf(source), source])).values()) {
    const { file, name, path } = source;

    try {
      const { module } = await runnerImport<Record<string, any>>(file, {
        root,
        configFile: false,
        logLevel: "silent",
        resolve,
        plugins: [{ name: "expressive:openapi", enforce: "pre", transform: (code, id) => (id.split("?")[0] === file ? `${code}\nexport { ${name} as ${EXPOSED}${name} };\n` : undefined) }],
      });

      const schema = path.reduce((value, key) => value[key], module[EXPOSED + name]);

      found.set(keyOf(source), schemas.adopt(path.at(-1) ?? name, schema["~standard"].jsonSchema.input({ target: "draft-2020-12" })));
    } catch (error) {
      open.push(`${[name, ...path].join(".")}: its JSON Schema isn't available, so it is described by its type - ${(error as Error).message}`);
    }
  }

  return found;
}
