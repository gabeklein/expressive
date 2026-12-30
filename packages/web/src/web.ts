import { flag } from "@expressive/cli";
import { Platform, type Built, type Page } from "@expressive/dev/command";
import hot from "@expressive/dom/vite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { normalizePath, type PluginOption, type ResolvedConfig, type ViteDevServer } from "vite";

import { entryOf, LAYOUT, outlined, placed } from "./document";
import { documentOf, html } from "./html";
import { images } from "./images";
import type { Rendered } from "./shell";

const SCRIPTS = "/.expressive/script/";
const MODULES = "/.expressive/module/";
/** Taken from Vite, which would load a module's address as a file. */
const OURS = /\bsrc="\/(?=\.expressive\/(?:script|module)\/)/g;

interface Script {
  file: string;
  module: boolean;
}

/** The browser: HTML pages rendered by `@expressive/dom`. */
export class Web extends Platform {
  static help = "Web options";

  name = "@expressive/web";

  html = flag({ default: true, help: "skip prerendering static pages in a build - every page renders in the browser" });

  #server?: ViteDevServer;
  #config?: ResolvedConfig;
  #scripts = new Map<string, Script>();
  #sources = new Set<string>();
  #warned?: string;

  plugins(): PluginOption[] {
    return [{ ...html(), configResolved: config => void (this.#config ??= config), configureServer: server => this.#serve(server) }, images(), hot()];
  }

  async page(url: string, document: () => Promise<unknown>) {
    const server = this.#server!;
    const { root, base, logger } = server.config;
    const named = new Map<string, Script>();
    const place = (file: string, module: boolean) => {
      const path = encodeURI(`${module ? MODULES : SCRIPTS}${relative(root, file).split(sep).join("/")}`);

      named.set(path, { file, module });
      return path;
    };
    let warned: string | undefined;
    const { shell } = await outlined(documentOf(root), root, document, place, message => {
      warned = message;
      if (message !== this.#warned) logger.warn(message);
    });

    this.#warned = warned;
    this.#scripts = named;

    return new Response(await server.transformIndexHtml("/index.html", shell.replace(OURS, `vite-ignore src="${base}`), url), { headers: { "content-type": "text/html" } });
  }

  async built({ dir, document, pages }: Built) {
    const { base, build, root } = this.#config!;
    const { bundle } = await import("./scripts");
    const file = join(dir, "index.html");
    const urls = new Map<string, string>();
    const place = async (file: string, module: boolean) => {
      const key = `${module} ${file}`;

      if (!urls.has(key)) {
        const { name, code } = await bundle(this.#config!, file, module, build.minify !== false);

        mkdirSync(join(dir, build.assetsDir), { recursive: true });
        writeFileSync(join(dir, build.assetsDir, name), code);
        urls.set(key, `${base.startsWith(".") ? "/" : base}${join(build.assetsDir, name).split(sep).join("/")}`);
      }

      return urls.get(key)!;
    };
    const { shell, written, head, error } = await outlined(readFileSync(file, "utf8"), root, document, place, console.warn);

    writeFileSync(file, shell);

    if (!this.html) return;

    let fault: Error | undefined;

    async function* settled(): AsyncGenerator<Page> {
      for await (const page of pages()) {
        const output = page.output as Rendered | undefined;

        if (output?.shell) {
          if (!written && !error) {
            fault = new Error(`${page.path} renders an <html>, which has to surround every page. ${LAYOUT}`);
            return;
          }

          output.shell = { ...(await placed(output.shell, entryOf(root), place)), over: head };
        }

        yield page;
      }
    }

    await (await import("./prerender")).prerender(dir, settled);

    if (fault) throw fault;
  }

  /** Serve the document's scripts bundled, reloading pages as one changes. */
  #serve(server: ViteDevServer) {
    server.middlewares.use(async (req, res, next) => {
      const script = this.#scripts.get(req.url!.split("?")[0].replace(server.config.base, "/"));

      if (!script) return next();

      try {
        const { bundle } = await import("./scripts");
        const { code, files } = await bundle(server.config, script.file, script.module, false);

        files.forEach(file => this.#sources.add(file));
        res.setHeader("content-type", "text/javascript");
        res.setHeader("cache-control", "no-cache");
        res.end(code);
      } catch (error) {
        next(error);
      }
    });

    server.watcher.on("change", file => {
      if (this.#sources.has(normalizePath(file))) server.ws.send({ type: "full-reload" });
    });

    return () => void (this.#server = server);
  }
}
