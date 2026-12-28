import { basename, dirname, relative, sep } from "node:path";

import type { Exports, Signature } from "../call";
import { kebab } from "../kebab";
import type { serverFor, Standing } from "../remote";
import { RESERVED, type Tree as CallTree } from "../route";
import type { ErrorClass, Parent, ClientClass } from "./scan";
import type { Leaf, Tree } from "./surface";

export const SCRIPT = /\.[cm]?[jt]sx?$/;

export interface Located {
  file: string;
  pattern: string[];
  module: string;
}

export interface Exposed extends Located {
  calls: string[];
  signatures: Record<string, Signature>;
  errors: ErrorClass[];
  /** The exported remote classes, each served as a call under its own name at `address`. */
  remotes?: (ClientClass & { address: string })[];
}

/**
 * A stub calling `name`, one parameter per argument of `signature` - its `length` matches the source's.
 *
 * Parameters are numbered, so a server parameter cannot shadow `call` or `at`.
 */
export function callOf(name: string, signature: Signature = [], call: string, at: string): string {
  const json = JSON.stringify;

  if (signature === null) return `(a0) => ${call}(${at}, ${json(name)}, a0)`;
  if (signature === "=") return `(a0 = undefined) => ${call}(${at}, ${json(name)}, a0)`;
  if (!signature.length) return `() => ${call}(${at}, ${json(name)})`;

  const pairs = signature.map((arg, i) => {
    if (arg.startsWith("...")) return [`...a${i}`, `${json(arg.slice(3))}: a${i}`];
    if (arg.endsWith("=")) return [`a${i} = undefined`, `${json(arg.slice(0, -1))}: a${i}`];

    return [`a${i}`, `${json(arg)}: a${i}`];
  });

  return `(${pairs.map(([param]) => param).join(", ")}) => ${call}(${at}, ${json(name)}, { ${pairs.map(([, key]) => key).join(", ")} })`;
}

/** Names a stub's own bindings so none is one of the module's exports. */
export function localsOf({ calls, errors, remotes = [] }: Pick<Exposed, "calls" | "errors" | "remotes">): (name: string) => string {
  const taken = new Set([...calls, ...[...errors, ...remotes].map(({ name }) => name)]);

  return name => {
    while (taken.has(name)) name = "_" + name;

    return name;
  };
}

export type Locate = (file: string) => Located | undefined;

export interface Stub {
  from?: string;
  at?: unknown;
}

export function locate(dir: string, file: string): Located | undefined {
  if (!file.startsWith(dir + sep) || !SCRIPT.test(file)) return;

  const pattern = relative(dir, file).split(sep);
  const name = pattern.pop()!.replace(SCRIPT, "");
  const dynamic = pattern.find(part => /^\[.*\]$/.test(part));

  if (dynamic) throw new Error(`${relative(dirname(dir), file)} is under ${dynamic} - folders are static path segments.`);

  return { file, pattern, module: name === "index" ? "" : name };
}

export const pathOf = ({ pattern }: Located) => "/" + pattern.join("/");

export class Manifest<E extends Exposed = Exposed> {
  readonly modules = new Map<string, E>();

  protected readonly last: Standing = new Map();

  classId(at: Located, name: string): string {
    return `${pathOf(at)}#${at.module ? `${at.module}:${name}` : name}`;
  }

  protected parentId(parent: Parent, locate: Locate): string {
    return "id" in parent ? parent.id : this.classId(locate(parent.file)!, parent.name);
  }

  stub(exposed: E, locate: Locate, { from = "@expressive/rpc", at = "/" + addressOf(exposed).join("/") }: Stub = {}): string {
    const json = JSON.stringify;
    const local = localsOf(exposed);
    const remotes = remoteLines(exposed, local);
    const imported = ["call", "define", ...(exposed.remotes?.length ? ["clientFor"] : [])].map(name => (local(name) === name ? name : `${name} as ${local(name)}`));

    return [
      `import { ${imported.join(", ")} } from ${json(from)};`,
      ...remotes.imports,
      ...this.parentImports(exposed),
      `const ${local("at")} = ${json(at)};`,
      ...exposed.calls.map(name => `export const ${name} = ${callOf(name, exposed.signatures[name], local("call"), local("at"))};`),
      ...this.errorLines(exposed, locate),
      ...remotes.lines,
      "",
    ].join("\n");
  }

  protected parentImports(exposed: E): string[] {
    const before = new Set<string>();

    for (const { parent } of exposed.errors)
      if (parent && "file" in parent && parent.file !== exposed.file) before.add(importOf(exposed.file, parent.file));

    return [...before].map(spec => `import ${JSON.stringify(spec)};`);
  }

  protected errorLines(exposed: E, locate: Locate): string[] {
    const json = JSON.stringify;
    const local = localsOf(exposed);

    return exposed.errors.map(({ name, parent }) => {
      const args = [json(this.classId(exposed, name)), json(name), ...(parent ? [json(this.parentId(parent, locate))] : [])];
      return `export const ${name} = ${local("define")}(${args.join(", ")});`;
    });
  }
}

function remoteLines({ remotes = [] }: Exposed, local: (name: string) => string) {
  const bases = new Map<string, string>();
  const imports: string[] = [];

  const lines = remotes.map(({ name, from, base, parent }) => {
    const key = `${base} from ${from}`;

    if (!parent && !bases.has(key)) {
      bases.set(key, local(`r${bases.size}`));
      imports.push(`import { ${base} as ${bases.get(key)} } from ${JSON.stringify(from)};`);
    }

    return `export const ${name} = /* @__PURE__ */ ${local("clientFor")}(${parent ?? bases.get(key)}, ${local("at")}, ${JSON.stringify(name)});`;
  });

  return { imports, lines };
}

function importOf(from: string, file: string): string {
  const rel = relative(dirname(from), file).replaceAll("\\", "/");
  return rel.startsWith(".") ? rel : "./" + rel;
}

export function groupLines(file: string, tree: Tree, local: (name: string) => string): string[] {
  const json = JSON.stringify;
  const imports = new Map<string, Map<string, string>>();
  const groups: string[] = [];
  let count = 0;

  const render = (node: Tree | Leaf): string => {
    if (node instanceof Map) return node.size ? `{ ${[...node].map(([key, child]) => `${json(key)}: ${render(child)}`).join(", ")} }` : "{}";

    const names = imports.get(node.file) ?? imports.set(node.file, new Map()).get(node.file)!;
    return names.get(node.name) ?? names.set(node.name, local(`t${count++}`)).get(node.name)!;
  };

  const exports = [...tree].map(([key, entry]) => {
    if (!(entry instanceof Map)) return `${render(entry)} as ${json(key)}`;

    const group = local(`g${groups.length}`);

    groups.push(`const ${group} = ${render(entry)};`);
    return `${group} as ${json(key)}`;
  });

  return [
    ...[...imports].map(([from, names]) => `import { ${[...names].map(([name, alias]) => `${name} as ${alias}`).join(", ")} } from ${json(importOf(file, from))};`),
    ...groups,
    `export { ${exports.join(", ")} };`,
  ];
}

export const addressOf = ({ pattern, module }: Located): string[] => (module ? [...pattern, module] : pattern);

const labelOf = ({ pattern, file }: Located) => [...pattern, basename(file)].join("/");


export interface Layer<G> {
  gate?: G;
  module?: Exposed;
  calls: Map<string, { exposed: Exposed; name: string; remote?: string }>;
  children: Map<string, Layer<G>>;
}

const behind = (exposed: Exposed, base: string, gated: (pattern: string) => boolean) =>
  ["", ...exposed.pattern]
    .map((_, i) => exposed.pattern.slice(0, i).join("/"))
    .filter(gated)
    .map(pattern => (pattern ? `${base}/${pattern}` : base || "/"));

type Load = (file: string) => Promise<Record<string, unknown>>;
type Route = (gate: never, children: CallTree) => CallTree;

export class Calls extends Manifest {
  classId(_at: Located, name: string): string {
    return name;
  }

  stub(exposed: Exposed, locate: Locate, { lines = [], ...stub }: Stub & { lines?: string[] } = {}): string {
    this.check(exposed);

    return super.stub(exposed, locate, stub) + lines.map(line => line + "\n").join("");
  }

  /** Each call's signature by its path. */
  signatures(): Record<string, Signature> {
    return Object.fromEntries([...this.modules.values()].flatMap(exposed => exposed.calls.map(name => [[...addressOf(exposed), name].join("/"), exposed.signatures[name]])));
  }

  check(exposed: Exposed) {
    const taken = [...addressOf(exposed), ...exposed.calls, ...(exposed.remotes ?? []).map(({ name }) => kebab(name))].find(name => RESERVED.has(name));

    if (taken) throw new Error(`${labelOf(exposed)}: "${taken}" is reserved for the client - name it otherwise.`);

    for (const other of this.modules.values()) {
      if (other.file === exposed.file) continue;

      const clash = exposed.errors.find(({ name }) => other.errors.some(error => error.name === name));

      if (clash) throw new Error(`${labelOf(exposed)} and ${labelOf(other)} both export an error class ${clash.name} - rename one where it is exported.`);
    }
  }

  layout<G>(gates: Map<string, G>): Layer<G> {
    const root: Layer<G> = { gate: gates.get(""), calls: new Map(), children: new Map() };

    const child = (layer: Layer<G>, key: string, path: string[], module?: Exposed): Layer<G> => {
      const found = layer.children.get(key);
      const clash = found && (found.module ?? module);

      if (clash) throw new Error(`/${path.join("/")} is both ${key}/ and ${labelOf(clash)} - rename one.`);
      if (found) return found;

      const made: Layer<G> = { gate: module ? undefined : gates.get(path.join("/")), module, calls: new Map(), children: new Map() };

      layer.children.set(key, made);

      return made;
    };

    for (const exposed of this.modules.values()) {
      this.check(exposed);

      let layer = root;

      exposed.pattern.forEach((part, i) => (layer = child(layer, part, exposed.pattern.slice(0, i + 1))));

      if (exposed.module) layer = child(layer, exposed.module, addressOf(exposed), exposed);

      for (const name of exposed.calls) layer.calls.set(name, { exposed, name });

      for (const { name, address } of exposed.remotes ?? []) {
        const id = kebab(name);
        const other = layer.calls.get(id);

        if (other) throw new Error(`${labelOf(exposed)}: ${other.name} and ${name} are both served at /${[...addressOf(exposed), id].join("/")} - rename one.`);

        layer.calls.set(id, { exposed, name, remote: address });
      }
    }

    const clashes = (layer: Layer<G>, path: string[]) => {
      for (const [key, sub] of layer.children) {
        const call = layer.calls.get(key);

        if (call) throw new Error(`${labelOf(call.exposed)}: ${call.name}() and /${[...path, key].join("/")} share a name - rename one.`);

        clashes(sub, [...path, key]);
      }
    };

    clashes(root, []);

    return root;
  }

  source(gates: Located[], base = ""): string {
    const json = JSON.stringify;
    const layout = this.layout(new Map(gates.map(gate => [gate.pattern.join("/"), gate])));
    const modules = [...this.modules.values()];
    const files = [...new Set([...modules.map(exposed => exposed.file), ...gates.map(gate => gate.file)])];
    const alias = (file: string) => `m${files.indexOf(file)}`;

    const render = (layer: Layer<Located>, indent: string): string => {
      const inner = indent + "  ";
      const entries = [
        ...[...layer.calls].map(([id, { exposed, name, remote }]) => `${inner}${json(id)}: ${remote ? `held[${json(remote)}]` : `${alias(exposed.file)}.${name}`},`),
        ...[...layer.children].map(([key, sub]) => `${inner}${json(key)}: ${render(sub, inner)},`),
      ];
      const body = entries.length ? `{\n${entries.join("\n")}\n${indent}}` : "{}";

      return layer.gate ? `route(${alias(layer.gate.file)}.default, ${body})` : body;
    };

    const errors = modules.filter(exposed => exposed.errors.length);
    const remotes = modules.flatMap(exposed => (exposed.remotes ?? []).map(({ name, address }) => `${json(address)}: { ${name}: ${alias(exposed.file)}.${name} }`));
    const gated = (pattern: string) => gates.some(gate => gate.pattern.join("/") === pattern);
    const lists = Object.fromEntries(modules.flatMap(exposed => (exposed.remotes ?? []).map(({ address }) => [address, behind(exposed, base, gated)])));

    return [
      `import { install, ${remotes.length ? "serverFor, " : ""}verify } from "@expressive/rpc/protocol";`,
      `import { handler, route } from "@expressive/rpc/http";`,
      ...files.map(file => `import * as ${alias(file)} from ${json(file)};`),
      "",
      "install();",
      "",
      ...errors.map(exposed => `verify(${json(labelOf(exposed))}, { calls: {}, classes: { ${exposed.errors.map(({ name }) => `${json(name)}: ${alias(exposed.file)}.${name}`).join(", ")} } });`),
      ...(remotes.length ? [`const held = serverFor({ ${remotes.join(", ")} }, ${json(lists)});`] : []),
      `const errors = { ${errors.flatMap(exposed => exposed.errors.map(({ name }) => `${json(name)}: ${alias(exposed.file)}.${name}`)).join(", ")} };`,
      "",
      `const api = ${render(layout, "")};`,
      "",
      `export const handle = handler(api, { errors, signatures: ${json(this.signatures())}${base ? `, base: ${json(base)}` : ""} });`,
      "",
    ].join("\n");
  }

  async build(serve: typeof serverFor, gates: Map<string, () => Promise<unknown>>, load: Load, route: Route, verify: (file: string, exports: Exports) => void, base = "") {
    const layout = this.layout(gates);
    const errors: Record<string, unknown> = {};
    const classes: Record<string, Record<string, unknown>> = {};
    const lists: Record<string, string[]> = {};

    for (const exposed of this.modules.values())
      for (const { name, address } of exposed.remotes ?? []) {
        classes[address] = { [name]: (await load(exposed.file))[name] };
        lists[address] = behind(exposed, base, pattern => gates.has(pattern));
      }

    const held = serve(classes, lists, this.last);

    const make = async (layer: Layer<() => Promise<unknown>>): Promise<CallTree> => {
      const tree: CallTree = {};

      for (const [id, { exposed, name, remote }] of layer.calls) tree[id] = (remote ? held[remote] : (await load(exposed.file))[name]) as CallTree[string];
      for (const [key, sub] of layer.children) tree[key] = await make(sub);

      return layer.gate ? route((await layer.gate()) as never, tree) : tree;
    };

    for (const exposed of this.modules.values()) {
      const module = await load(exposed.file);
      const classes = Object.fromEntries(exposed.errors.map(({ name }) => [name, module[name]]));

      verify(exposed.file, { calls: {}, classes });
      Object.assign(errors, classes);
    }

    return { tree: await make(layout), errors, signatures: this.signatures() };
  }
}
