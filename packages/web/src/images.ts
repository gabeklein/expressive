import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { imageSize } from "image-size";
import { normalizePath, type Plugin, type ResolvedConfig } from "vite";

import { serverOnly } from "./scripts";

const IMAGE = "\0expressive:image:";
/** Below any rule of the app's, so a width alone keeps an image's shape. */
const RULE = ":where(img[data-image]){height:auto}";
const SOURCE = /\.([cm]?[jt]sx|mdx)$/;
const RUNTIME = /\/jsx-(dev-)?runtime$/;
const LOCAL = /^\.{1,2}\//;
const RASTER = /^\.(jpe?g|png|webp|avif)$/i;

/** Widths an image is offered at, up to its own. */
const WIDTHS = [480, 800, 1200, 1800, 2700];
const PREVIEW = 24;

interface Node {
  type: string;
  start: number;
  end: number;
  [key: string]: any;
}

type Sharp = typeof import("sharp");

/** What a build makes of one image. */
interface Made {
  /** Each file by its width, narrowest first. */
  files: [width: number, file: string][];
  /** A few pixels of it, as a `data:` URL - none where it is see-through. */
  preview?: string;
}

/**
 * Makes an `<img>` whose `src` names a file beside its module ready for the page: its URL and size, and in a build with `sharp` installed, narrower WebP copies and a blurred preview.
 *
 * Props written on the element win over what it adds. Any other `src` is left as written.
 */
export function images(): Plugin {
  let config: ResolvedConfig;
  let sharp: Promise<Sharp | undefined> | undefined;

  let used = false;

  const making = new Map<string, Promise<Made>>();

  const load = async () => {
    try {
      const path = createRequire(join(config.root, "package.json")).resolve("sharp");

      return (await import(/* @vite-ignore */ pathToFileURL(path).href)).default as Sharp;
    } catch {
      config.logger.info("Images keep their full size - install sharp for a build to make smaller copies and previews.");
    }
  };

  return {
    name: "expressive:images",

    configResolved: resolved => void (config = resolved),

    resolveId(id) {
      if (id.startsWith(IMAGE)) return id;
    },

    async load(id) {
      if (!id.startsWith(IMAGE)) return;

      const file = id.slice(IMAGE.length);
      const source = readFileSync(file);

      this.addWatchFile(file);

      const { width, height } = sizeOf(source);
      const resized = width && config.command == "build" && RASTER.test(extname(file)) && (await (sharp ??= load()));
      const key = `${file} ${digest(source)}`;

      if (resized && !making.has(key)) making.set(key, make(resized, source, file, width, join(config.cacheDir, "expressive-images")));

      const made = resized ? await making.get(key)! : undefined;
      const files = made?.files.length ? made.files : [[width, file]] as Made["files"];
      const set = files.map(([width], i) => `\${file${i}} ${width}w`).join(", ");

      return [
        ...files.map(([, path], i) => `import file${i} from ${JSON.stringify(normalizePath(path) + (files.length > 1 ? "?no-inline" : ""))};`),
        `export const src = file${files.length - 1};`,
        `export const width = ${width};`,
        `export const height = ${height};`,
        `export const srcSet = ${files.length > 1 ? `\`${set}\`` : undefined};`,
        `export const style = ${JSON.stringify(made?.preview && { background: `center / cover no-repeat content-box url(${made.preview})` })};`,
      ].join("\n");
    },

    transform(code, id) {
      const file = id.split("?")[0];

      if (!SOURCE.test(file) || file.includes("/node_modules/") || !/\bimg\b/.test(code)) return;

      const { body } = this.parse(code) as unknown as { body: Node[] };
      const found = elements(body);

      if (!found.length) return;

      used = true;

      const imports = new Map<string, string>();
      const edits = found.map(({ props, src, last }) => {
        const [, path, rest] = /^([^?#]*)(.*)$/s.exec(src.value.value)!;
        const image = locate(path, file, config.root);
        const name = imports.get(image) ?? `__image${imports.size}`;

        imports.set(image, name);

        return { props, src, text: write(code, name, props, src, last, rest) };
      });

      let out = code;

      for (const { props, text } of edits.sort((a, b) => b.props.start - a.props.start)) out = out.slice(0, props.start) + text + out.slice(props.end);

      return { code: out + [...imports].map(([image, name]) => `\nimport * as ${name} from ${JSON.stringify(IMAGE + normalizePath(image))};`).join(""), map: null };
    },

    transformIndexHtml: () => (used || config.command == "serve" ? [{ tag: "style", children: RULE, injectTo: "head" }] : []),
  };
}

const digest = (source: Buffer) => createHash("sha256").update(source).digest("hex").slice(0, 12);

/** An image's size as shown - turned as its EXIF data says. Neither for one that has none, as some SVGs. */
function sizeOf(source: Buffer): { width?: number; height?: number } {
  try {
    const { width, height, orientation = 1 } = imageSize(source);

    return orientation > 4 ? { width: height, height: width } : { width, height };
  } catch {
    return {};
  }
}

async function make(sharp: Sharp, source: Buffer, file: string, own: number, cache: string): Promise<Made> {
  const { hasAlpha, pages = 1 } = await sharp(source).metadata();

  if (pages > 1) return { files: [] };

  const upright = sharp(source).rotate();
  const kind = extname(file);
  const dir = join(cache, digest(source));
  const quality = kind.toLowerCase() == ".png" ? 90 : 80;
  const largest = Math.min(own, WIDTHS[WIDTHS.length - 1]);
  const widths = [...WIDTHS.filter(width => width < largest * 0.9), largest];

  mkdirSync(dir, { recursive: true });

  const files = await Promise.all(
    widths.map(async (width): Promise<[number, string]> => {
      const path = join(dir, `${basename(file, kind)}-${width}.webp`);

      if (!existsSync(path)) {
        const part = `${path}.${process.pid}`;

        writeFileSync(part, await upright.clone().resize({ width }).webp({ quality }).toBuffer());
        renameSync(part, path);
      }

      return [width, path];
    }),
  );
  const shown = own > PREVIEW * 4 && (!hasAlpha || (await sharp(source).stats()).isOpaque);
  const preview = shown ? `data:image/webp;base64,${(await upright.clone().resize({ width: PREVIEW }).webp({ quality: 40 }).toBuffer()).toString("base64")}` : undefined;

  return { files, preview };
}

/** Every `<img>` of a compiled module with a written `src` beside it. */
function elements(body: Node[]) {
  const runtime = new Set(body.filter(node => node.type == "ImportDeclaration" && RUNTIME.test(node.source.value)).flatMap(node => node.specifiers.map((each: Node) => each.local.name)));
  const found: { props: Node; src: Node; last: boolean }[] = [];

  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node != "object") return;

    const { type, callee, arguments: args } = node as Node;

    if (type == "CallExpression" && runtime.has(callee.name) && args[1]?.type == "ObjectExpression" && named(args[0])) {
      const { properties } = args[1];
      const src = properties.findLast((each: Node) => keyOf(each) == "src");

      if (src && LOCAL.test(src.value.value)) found.push({ props: args[1], src, last: !properties.slice(properties.indexOf(src)).some((each: Node) => each.type == "SpreadElement") });
    }

    Object.values(node).forEach(visit);
  };

  visit(body);
  return found;
}

/** An `img` - as written, or as MDX reads markdown's from its components. */
const named = (type: Node) => type.value === "img" || (type.type == "MemberExpression" && type.object.name == "_components" && type.property.name == "img");

const keyOf = (property: Node): string | undefined => property.key && (property.key.name ?? property.key.value);

/** The file `path` names from the module at `from`. */
function locate(path: string, from: string, root: string) {
  const at = resolve(dirname(from), path);
  const file = existsSync(at) ? at : resolve(dirname(from), decodeURI(path));

  if (!existsSync(file)) throw new Error(`<img src="${path}"> names no file - ${file} does not exist. For a file in public/, write "/${basename(path)}".`);
  if (serverOnly(root, file)) throw new Error(`<img src="${path}"> names ${relative(root, file)} - it is private to the server, and the client gets none of it.`);

  return file;
}

/** Props of an element showing `image`, its own over what is added. */
function write(code: string, image: string, props: Node, src: Node, last: boolean, rest: string) {
  const own = new Map<string | undefined, Node>(props.properties.map((each: Node) => [keyOf(each), each.value]));
  const swaps: [Node, string][] = [[src.value, `${image}.src${rest && ` + ${JSON.stringify(rest)}`}`]];
  const added: string[] = [];

  if (last && !rest) {
    const [width, height] = ["width", "height"].map(key => own.has(key) && Number(own.get(key)!.value));
    const wide = width || (height ? `(Math.round(${height} * ${image}.width / ${image}.height) || undefined)` : `${image}.width`);
    const style = own.get("style");
    const loading = own.get("loading");

    added.push(`loading: "lazy"`, `decoding: "async"`);

    if (width === false && height === false) added.push(`width: ${wide}`, `height: ${image}.height`);
    else if (width && height === false) added.push(`height: Math.round(${width} * ${image}.height / ${image}.width) || undefined`);
    else if (height && width === false) added.push(`width: ${wide}`);

    if (height === false) added.push(`"data-image": ""`);
    if (!own.has("srcSet")) added.push(`srcSet: ${image}.srcSet`, `sizes: ${image}.srcSet && \`${!loading || loading.value == "lazy" ? "auto, " : ""}(max-width: \${${wide}}px) 100vw, \${${wide}}px\``);
    if (style) swaps.push([style, `{ ...${image}.style, ...${code.slice(style.start, style.end)} }`]);
    else added.push(`style: ${image}.style`);
  }

  let out = code.slice(props.start + 1, props.end - 1);

  for (const [{ start, end }, text] of swaps.sort(([a], [b]) => b.start - a.start)) out = out.slice(0, start - props.start - 1) + text + out.slice(end - props.start - 1);

  return `{ ${added.map(each => `${each}, `).join("")}${out} }`;
}
