import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { createServer, parseAst } from "vite";
import { afterEach, expect, it, vi } from "vitest";

import { images } from "./images";
import { expressive, runBuild } from "./vite";

const PACKAGES = fileURLToPath(new URL("../../", import.meta.url));
const ALIAS = [
  { find: /^@expressive\/([^/]+)$/, replacement: `${PACKAGES}$1/src` },
  { find: /^@expressive\/(?!(?:dev|web)\/(?:fetch|node)$)([^/]+)\/(.+)$/, replacement: `${PACKAGES}$1/src/$2` },
];
const CONFIG = `export default { logLevel: "silent", resolve: { alias: [${ALIAS.map(({ find, replacement }) => `{ find: ${find}, replacement: ${JSON.stringify(replacement)} }`)}] } };`;

const dirs: string[] = [];

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

const picture = (width: number, height: number, channels: 3 | 4 = 3) => sharp({ create: { width, height, channels, background: { r: 200, g: 80, b: 20, alpha: 0.5 } } });
const page = (img: string) => `export default () => ${img};`;

function project(files: Record<string, string | Buffer>, resizes = true) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "images-")));

  dirs.push(root);

  for (const [path, source] of Object.entries({ "package.json": "{}", "vite.config.mjs": CONFIG, ...files })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), source);
  }

  if (resizes) {
    mkdirSync(join(root, "node_modules"));
    symlinkSync(join(dirname(createRequire(import.meta.url).resolve("sharp")), ".."), join(root, "node_modules/sharp"));
  }

  return root;
}

async function built(files: Record<string, string | Buffer>, resizes?: boolean) {
  const root = project(files, resizes);

  await runBuild(root);

  const dist = join(root, "dist/client");
  const read = (path: string) => readFileSync(join(dist, path));

  return {
    root,
    read,
    assets: readdirSync(join(dist, "assets")),
    img: (path = "") => {
      const [tag] = /<img[^>]*>/.exec(read(join(path, "index.html")).toString())!;

      return Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));
    },
  };
}

it("will offer an image beside its module at narrower widths, with its size and a preview", { timeout: 60_000 }, async () => {
  const jpeg = await picture(1600, 900).jpeg().toBuffer();
  const { assets, img, read, root } = await built({
    "app/index.tsx": page(`<img src="./harbor.jpg" alt="Harbor" />`),
    "app/harbor.jpg": jpeg,
    "app/(huge).tsx": page(`<img src="../shared/my%20photo.png" />`),
    "shared/my photo.png": await picture(6000, 3000).png().toBuffer(),
    "app/(turned).tsx": page(`<img src="./turned.jpg" />`),
    "app/turned.jpg": await picture(700, 300).withMetadata({ orientation: 6 }).jpeg().toBuffer(),
    "app/(small).tsx": page(`<img src="./small.webp" />`),
    "app/small.webp": await picture(40, 20).webp().toBuffer(),
    "app/(clear).tsx": page(`<img src="./clear.png" style="framed" />`),
    "app/clear.png": await picture(600, 600, 4).png().toBuffer(),
    "app/(moving).tsx": page(`<img src="./moving.webp" />`),
    "app/moving.webp": await sharp(Buffer.concat([Buffer.alloc(300 * 300 * 3, 10), Buffer.alloc(300 * 300 * 3, 200)]), { raw: { width: 300, height: 600, channels: 3, pageHeight: 300 } }).webp().toBuffer(),
    "app/(drawn).tsx": page(`<img src="./drawn.svg#part" />`),
    "app/drawn.svg": `<svg xmlns="http://www.w3.org/2000/svg"><path id="part" d="${"M0 0".repeat(2000)}"/></svg>`,
    "app/(plain).tsx": page(`<img src="./drawn.svg" width={30} />`),
  });
  const home = img();

  expect(home).toMatchObject({ alt: "Harbor", loading: "lazy", decoding: "async", width: "1600", height: "900", sizes: "auto, (max-width: 1600px) 100vw, 1600px" });
  expect(home.srcset).toMatch(/^\/assets\/harbor-480-\S+\.webp 480w, \/assets\/harbor-800-\S+ 800w, \/assets\/harbor-1200-\S+ 1200w, (\S+) 1600w$/);
  expect(home.srcset).toContain(`${home.src} 1600w`);
  expect(home.style).toMatch(/^background: center \/ cover no-repeat content-box url\(data:image\/webp;base64,/);
  expect(await sharp(read(home.srcset.split(" ")[0])).metadata()).toMatchObject({ format: "webp", width: 480, height: 270 });
  for (const path of ["index.html", "huge/index.html", "200.html"]) expect(read(path).toString()).toContain("<style>:where(img[data-image]){height:auto}</style>");

  expect(img("huge")).toMatchObject({ width: "6000", height: "3000", src: expect.stringMatching(/my%20photo-2700-/), srcset: expect.stringMatching(/ 1800w, \S+ 2700w$/) });
  expect(img("turned")).toMatchObject({ width: "300", height: "700" });
  expect(img("small")).not.toHaveProperty("srcset");
  expect(img("small")).not.toHaveProperty("style");
  expect(img("clear").srcset).toMatch(/ 480w, \S+ 600w$/);
  expect(img("clear")).toMatchObject({ class: "framed" });
  expect(img("clear")).not.toHaveProperty("style");
  expect(img("moving")).toMatchObject({ width: "300", height: "300" });
  expect((await sharp(Buffer.from(img("moving").src.split(",")[1], "base64")).metadata()).pages).toBe(2);
  expect(img("drawn")).toEqual({ src: expect.stringMatching(/drawn-[^/]+\.svg#part$/) });
  expect(img("plain")).toEqual({ loading: "lazy", decoding: "async", width: "30", "data-image": "", src: expect.stringMatching(/drawn-[^/]+\.svg$/) });
  expect(assets.some(name => /\.(jpg|png)$/.test(name))).toBe(false);

  const [made] = readdirSync(join(root, "node_modules/.vite/expressive-images"));
  const kept = join(root, "node_modules/.vite/expressive-images", made);
  const before = readdirSync(kept).map(name => statSync(join(kept, name)).mtimeMs);

  await runBuild(root);
  expect(readdirSync(kept).map(name => statSync(join(kept, name)).mtimeMs)).toEqual(before);
});

it("will keep the rule for an image's shape in a document the app writes", { timeout: 30_000 }, async () => {
  const { img, read } = await built({
    "app/index.tsx": `import { Route } from "@expressive/web";
      export default class Site extends Route {
        Frame({ children }: any) { return <html lang="en"><head><title>Site</title></head><body>{children}</body></html>; }
        Index() { return <img src="./harbor.jpg" />; }
      }`,
    "app/harbor.jpg": await picture(600, 300).jpeg().toBuffer(),
  });

  expect(img().srcset).toMatch(/ 480w, \S+ 600w$/);
  for (const path of ["index.html", "200.html"]) expect(read(path).toString().split(":where(img[data-image]){height:auto}")).toHaveLength(2);
});

it("will give an image its size alone where sharp isn't installed", { timeout: 30_000 }, async () => {
  const info = vi.spyOn(console, "log").mockImplementation(() => {});
  const { img } = await built(
    {
      "vite.config.mjs": CONFIG.replace("silent", "info"),
      "app/index.tsx": page(`<><img src="./harbor.jpg" /><img src="./other.jpg" /></>`),
      "app/harbor.jpg": await picture(1600, 900).jpeg().toBuffer(),
      "app/other.jpg": await picture(900, 900).jpeg().toBuffer(),
    },
    false,
  );
  const said = info.mock.calls.flat().filter(line => String(line).includes("sharp"));

  info.mockRestore();
  expect(img()).toEqual({ loading: "lazy", decoding: "async", width: "1600", height: "900", "data-image": "", src: expect.stringMatching(/^\/assets\/harbor-[^/]+\.jpg$/) });
  expect(new Set(said)).toEqual(new Set(["Images keep their full size - install sharp for a build to make smaller copies and previews."]));
});

it("will show the file itself in dev", async () => {
  const root = project({ "app/index.tsx": page(`<img src="./harbor.jpg" />`), "app/harbor.jpg": await picture(1600, 900).jpeg().toBuffer() });
  const server = await createServer({ root, configFile: false, logLevel: "silent", plugins: [expressive()], resolve: { alias: ALIAS }, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, watch: null, ws: false } });

  try {
    const id = `\0expressive:image:${join(root, "app/harbor.jpg")}`;

    await expect(server.ssrLoadModule(id)).rejects.toThrow();

    expect((await server.transformRequest("/app/index.tsx"))!.code).toContain("__image0.src");

    const image = await server.ssrLoadModule(id);

    expect({ ...image }).toEqual({ src: "/app/harbor.jpg", width: 1600, height: 900, srcSet: undefined, style: undefined });
  } finally {
    await server.close();
  }
});

/** What a module's elements are given, with `__image0` standing for the file. */
function given(props: string, { type = `"img"`, runtime = "@expressive/web/jsx-runtime", id = "app/page.tsx" } = {}) {
  const root = project({ "app/a.jpg": "", "app/b.jpg": "", "app/_c.jpg": "", "app/_d/e.jpg": "", "api/f.jpg": "" }, false);
  const plugin = images() as any;

  plugin.configResolved({ root });

  const { code } = plugin.transform.call({ parse: parseAst }, `import { jsx as _jsx } from "${runtime}";\nout(_jsx(${type}, ${props}));`, join(root, id)) ?? {};

  if (!code) return;

  const out = vi.fn();
  const image = { src: "/a.jpg", width: 1000, height: 500, srcSet: "set", style: { background: "preview" } };

  new Function("_jsx", "out", "_components", "__image0", "mine", "style", code.replace(/^import .*$/gm, ""))((_: unknown, props: object) => props, out, {}, image, { width: 7, style: { color: "red" } }, "framed");

  return out.mock.calls[0][0];
}

const ADDED = { loading: "lazy", decoding: "async", width: 1000, height: 500, "data-image": "", srcSet: "set", sizes: "auto, (max-width: 1000px) 100vw, 1000px", style: { background: "preview" }, src: "/a.jpg" };

it("will keep what an element says over what is added", () => {
  expect(given(`{ src: "./a.jpg" }`)).toEqual(ADDED);
  expect(given(`{ src: "./a.jpg", loading: "eager", decoding: "sync" }`)).toEqual({ ...ADDED, loading: "eager", decoding: "sync", sizes: "(max-width: 1000px) 100vw, 1000px" });
  expect(given(`{ src: "./a.jpg", loading: "lazy", sizes: "50vw" }`)).toEqual({ ...ADDED, sizes: "50vw" });
  expect(given(`{ src: "./a.jpg", srcSet: "mine" }`)).toEqual({ ...ADDED, srcSet: "mine", sizes: undefined });
  expect(given(`{ style: { color: "red" }, "src": "./a.jpg" }`)).toEqual({ ...ADDED, style: [{ background: "preview" }, { color: "red" }] });
  expect(given(`{ style, src: "./a.jpg" }`)).toEqual({ ...ADDED, style: [{ background: "preview" }, "framed"] });
  expect(given(`{ src: "./a.jpg", style: (mine, style) }`)).toEqual({ ...ADDED, style: [{ background: "preview" }, "framed"] });
  expect(given(`{ ...mine, src: "./a.jpg" }`)).toEqual({ ...ADDED, width: 7, style: { color: "red" } });
  expect(given(`{ src: "./a.jpg", ...mine }`)).toEqual({ src: "/a.jpg", width: 7, style: { color: "red" } });
});

it("will size an image from the side an element gives", () => {
  const { height: _height, "data-image": _mark, ...rest } = ADDED;

  expect(given(`{ src: "./a.jpg", width: 400 }`)).toEqual({ ...ADDED, width: 400, height: 200, sizes: "auto, (max-width: 400px) 100vw, 400px" });
  expect(given(`{ src: "./a.jpg", height: "50" }`)).toEqual({ ...rest, width: 100, height: "50", sizes: "auto, (max-width: 100px) 100vw, 100px" });
  expect(given(`{ src: "./a.jpg", width: 10, height: 10 }`)).toEqual({ ...rest, width: 10, height: 10, sizes: "auto, (max-width: 10px) 100vw, 10px" });
  expect(given(`{ src: "./a.jpg", width: "100%" }`)).toMatchObject({ width: "100%", "data-image": "", sizes: ADDED.sizes });
  expect(given(`{ src: "./a.jpg", width: mine.width }`)).not.toHaveProperty("height");
  expect(given(`{ src: "./a.jpg", height: mine.width }`)).not.toHaveProperty("width");
});

it("will take markdown's images, and leave any other element or source", () => {
  expect(given(`{ src: "./a.jpg" }`, { type: "_components.img", id: "app/page.mdx" })).toEqual(ADDED);

  for (const props of [`{ src: "/a.jpg" }`, `{ src: "https://x.dev/a.jpg" }`, `{ src: mine.src }`, `{ alt: "./img.jpg" }`, `mine`]) expect(given(props)).toBeUndefined();

  expect(given(`{ src: "./a.jpg" }`, { type: `"img-x"` })).toBeUndefined();
  expect(given(`{ src: "./a.jpg" }`, { type: "mine.img" })).toBeUndefined();
  expect(given(`{ src: "./a.jpg" }`, { runtime: "./own" })).toBeUndefined();
  expect(given(`{ src: "./a.jpg" }`, { id: "app/page.ts" })).toBeUndefined();
  expect(given(`{ src: "./a.jpg" }`, { id: "node_modules/x/page.jsx" })).toBeUndefined();
});

it("will show an image given inside another's props", () => {
  expect(given(`{ src: "./a.jpg", title: _jsx("img", { src: "./a.jpg", width: 400 }).height }`)).toEqual({ ...ADDED, title: 200 });
});

it("will leave the server's own modules as written", () => {
  for (const id of ["api/mail.tsx", "app/_mail.tsx"]) expect(given(`{ src: "./a.jpg" }`, { id })).toBeUndefined();
});

it("will fail for an image that isn't there, or that is the server's", () => {
  expect(() => given(`{ src: "./gone.jpg" }`)).toThrow(/^<img src="\.\/gone\.jpg"> names no file - \S+gone\.jpg does not exist\. For a file in public\/, write "\/gone\.jpg"\.$/);

  for (const [src, name] of [["./_c.jpg", "app/_c.jpg"], ["./_d/e.jpg", "app/_d/e.jpg"], ["../api/f.jpg", "api/f.jpg"]])
    expect(() => given(`{ src: "${src}" }`)).toThrow(`<img src="${src}"> names ${name} - it is private to the server, and the client gets none of it.`);
});
