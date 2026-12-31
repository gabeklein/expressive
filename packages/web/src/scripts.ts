import { existsSync, realpathSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { build, normalizePath, type ResolvedConfig, type Rollup } from "vite";

const SCRIPT = /<script\b[^>]*>/g;
const SOURCE = /(\ssrc=")(\.{1,2}\/[^"]+)(")/;
const MODULE = /\stype="module"/;
const CODE = /\.([cm]?[jt]sx?|json)$/;
const ADDRESS = /\bimport\s*\.\s*meta\s*\.\s*url\b/;

export type Config = Pick<ResolvedConfig, "root" | "mode" | "envDir" | "define" | "resolve">;

export interface Bundled {
  /** Its name and hash, without a folder. */
  name: string;
  code: string;
  /** The files it was made from. */
  files: string[];
}

/** Replace the source of each `<script>` naming a file relative to `dir` with where `place` puts it. */
export async function scripts(head: string, dir: string, place: (file: string, module: boolean) => Promise<string> | string) {
  let out = "";
  let end = 0;

  for (const { 0: tag, index } of head.matchAll(SCRIPT)) {
    const src = SOURCE.exec(tag)?.[2];

    if (!src) continue;

    const file = resolve(dir, src);

    if (!existsSync(file)) throw new Error(`<script src="${src}"> names no file - ${file} does not exist.`);

    const url = await place(file, MODULE.test(tag));

    out += head.slice(end, index) + tag.replace(SOURCE, (_, open, _src, close) => open + url + close);
    end = index + tag.length;
  }

  return out + head.slice(end);
}

/** One file and what it imports as a script that runs on its own - a classic one, or a `module`. */
export async function bundle({ root, mode, envDir, define, resolve: { alias } }: Config, file: string, module: boolean, minify: boolean): Promise<Bundled> {
  const files = new Set<string>();
  const { output } = (await build({
    root,
    mode,
    envDir,
    define,
    resolve: { alias },
    configFile: false,
    publicDir: false,
    logLevel: "warn",
    plugins: [{ name: "expressive:script", enforce: "pre", transform: (code, id) => void (id.startsWith("\0") || files.add(checked(root, id, code))) }],
    build: { write: false, minify, modulePreload: false, rollupOptions: { input: file, output: { format: module ? "es" : "iife", entryFileNames: "[name]-[hash].js", codeSplitting: false } } },
  })) as Rollup.RollupOutput;
  const [chunk] = output;

  return { name: chunk.fileName, code: chunk.code, files: [...files] };
}

/** The file of module `id`, failing for what a script of the document can't carry: server code, and anything not script. */
function checked(root: string, id: string, code: string) {
  const file = real(id.split("?")[0]);
  const name = relative(real(root), file);

  if (serverOnly(root, file)) throw new Error(`A <script> of the document imports ${name} - it is server code, and the client gets none of it.`);
  if (id.includes("?") || !CODE.test(file)) throw new Error(`A <script> of the document imports ${name} - it can import only scripts and JSON.`);
  if (ADDRESS.test(code)) throw new Error(`${name} reads import.meta.url, which a <script> of the document can't use.`);

  return normalizePath(file);
}

/** Whether a file is in `api/`, or named or placed as private in `app/`. */
export function serverOnly(root: string, path: string) {
  const file = real(path);
  const inside = (dir: string) => file.startsWith(real(join(root, dir)) + sep);
  const hidden = () => relative(real(join(root, "app")), file).split(sep).some(part => part.startsWith("_"));

  return inside("api") || (inside("app") && hidden());
}

const real = (path: string) => (existsSync(path) ? realpathSync.native(path) : path);
