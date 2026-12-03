const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".wasm": "application/wasm",
};

const node = () => ({ fs: process.getBuiltinModule("node:fs"), path: process.getBuiltinModule("node:path") });

/** A file under `dir` as a response, typed by extension - opened on first read. */
export function fileResponse(dir: string, pathname: string): Response | undefined {
  const { fs, path } = node();
  const root = path.resolve(dir);
  let file: string;

  try {
    file = path.join(root, path.normalize(decodeURIComponent(pathname)));
  } catch {
    return;
  }

  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return;

  let chunks: AsyncIterator<Uint8Array> | undefined;

  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await (chunks ??= fs.createReadStream(file)[Symbol.asyncIterator]()).next();

      if (done) controller.close();
      else controller.enqueue(value);
    },
    async cancel() {
      await chunks?.return!();
    },
  }, { highWaterMark: 0 });

  return new Response(body, { headers: { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" } });
}

/** A file under `dir`, else its `<path>/index.html` - as `ASSETS` and the built server resolve them. */
export function staticFile(dir: string, pathname: string): Response | undefined {
  return fileResponse(dir, pathname) ?? fileResponse(dir, node().path.join(pathname, "index.html"));
}

/** `dir`'s files as the node target's `assets`, caching those under `immutable` for a year. */
export function served(dir: string, immutable: string): { fetch(request: Request): Promise<Response> } {
  return {
    async fetch({ url }) {
      const { pathname } = new URL(url);
      const found = staticFile(dir, pathname);

      if (!found) return new Response("Not found", { status: 404 });
      if (pathname.startsWith(immutable)) found.headers.set("cache-control", "public, max-age=31536000, immutable");

      return found;
    },
  };
}
