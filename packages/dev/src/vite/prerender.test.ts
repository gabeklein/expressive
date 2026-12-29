import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Page } from "../platform";
import { Web } from "@expressive/web/web";
import type { Kept } from "./modules";

const launch = vi.hoisted(() => vi.fn());

vi.mock("./render", () => ({ launch }));

import { prerender as run } from "./prerender";

const web = Web.new();
const prerender = async (root: string, options = {}, kept?: Kept) => {
  const pages: Page[] = [];

  for await (const page of run(root, options, kept, web)) pages.push(page);

  return pages;
};

const dirs: string[] = [];
let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  launch.mockReset();
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function built(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "prerender-"));
  dirs.push(root);

  for (const [file, source] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), source);
  }

  return root;
}

function renderer(render: (path: string) => Partial<Page> | "decided" | "unmatched" | null, listed: string[] = []) {
  const close = vi.fn();

  launch.mockResolvedValueOnce({
    paths: async () => listed,
    render: async (path: string) => {
      const page = render(path);
      return page && (typeof page == "string" ? page : { path, files: [], output: path, ...page });
    },
    close,
  });

  return { close };
}

describe("prerender", () => {
  it("will yield each listed page once as rendered, its path encoded as a browser reports it", async () => {
    const { close } = renderer(() => ({}), ["/", "/about", "/blog/hello/", "/about", "/blog/a b", "/blog/caf%C3%A9"]);
    const kept: Kept = [];

    expect(await prerender("/app", { pretty: true }, kept)).toEqual(
      ["/", "/about", "/blog/hello", "/blog/a%20b", "/blog/caf%C3%A9"].map(path => ({ path, files: [], output: path })),
    );
    expect(launch).toHaveBeenCalledWith("/app", { pretty: true }, kept, web);
    expect(close).toHaveBeenCalled();
  });

  it("will say why a page has no output, and warn for a failed or unmatched one", async () => {
    renderer(path => {
      if (path == "/a") return { path: "/" };
      if (path == "/c") throw new Error("broke");
      if (path == "/d") return "decided";
      if (path == "/e") return null;
      if (path == "/typo") return "unmatched";
      return {};
    }, ["/a", "/c", "/d", "/e", "/f", "/typo", "relative", "/x/../d", "/q?x=1", "/%E0%A4%A", 7 as any]);

    expect(await prerender("/app")).toEqual([
      { path: "/a", files: [], left: "redirect" },
      { path: "/d", files: [], left: "redirect" },
      { path: "/e", files: [], left: "server" },
      { path: "/f", files: [], output: "/f" },
    ]);
    expect(warn.mock.calls.map(([message]: unknown[]) => message)).toEqual([
      "/c was not prerendered: broke",
      "/typo matches no route - not prerendered.",
      "relative is not an absolute path - not prerendered.",
      "/x/../d is not an absolute path - not prerendered.",
      "/q?x=1 is not an absolute path - not prerendered.",
      "/%E0%A4%A is not an absolute path - not prerendered.",
      "7 is not an absolute path - not prerendered.",
    ]);
  });

  it("will tell pages that decide in a real bundle, warning for a listed path no route matches", { timeout: 60_000 }, async () => {
    const { launch: real } = await vi.importActual<typeof import("./render")>("./render");
    const packages = fileURLToPath(new URL("../../../", import.meta.url));
    const config = `export default { build: { rolldownOptions: { checks: { pluginTimings: false } } }, resolve: { alias: [
      { find: /^@expressive\\/([^/]+)$/, replacement: ${JSON.stringify(packages)} + "$1/src" },
      { find: /^@expressive\\/([^/]+)\\/(.+)$/, replacement: ${JSON.stringify(packages)} + "$1/src/$2" },
    ] } };`;
    const root = built({
      "vite.config.mjs": config,
      "app/index.tsx": `export default () => <p>home</p>;`,
      "app/(old).tsx": `import { Redirect } from "@expressive/dev"; export default () => { throw new Redirect("/"); };`,
      "app/(away).tsx": `import { Redirect } from "@expressive/dev"; export default () => { throw new Redirect("https://auth.example.com/login"); };`,
      "app/(lost).tsx": `import { NotFound } from "@expressive/dev"; export default () => { throw new NotFound(); };`,
      "app/(blog)/[slug].tsx": `import { NotFound, Route } from "@expressive/dev";
        export default class Post extends Route {
          slug = "";
          static paths = () => ["/blog/a", "/blog/gone", "/blgo/typo"];
          render() { const { slug } = this; if (slug == "gone") throw new NotFound(); return <h1>{slug}</h1>; }
        }`,
    });

    launch.mockImplementationOnce(real);

    const pages = await prerender(root);

    expect(pages.filter(page => page.output).map(({ path }) => path)).toEqual(["/", "/blog/a"]);
    expect(pages.filter(page => page.left == "redirect")).toHaveLength(4);
    expect(warn.mock.calls.map(([message]: unknown[]) => message)).toEqual(["/blgo/typo matches no route - not prerendered."]);
  });

  it("will close the renderer if listing paths fails, or reading stops early", async () => {
    const close = vi.fn();

    launch.mockResolvedValueOnce({ paths: async () => { throw new Error("no list"); }, render: vi.fn(), close });

    await expect(prerender("/app")).rejects.toThrow("no list");
    expect(close).toHaveBeenCalled();

    const early = renderer(() => ({}), ["/", "/about"]);

    for await (const _ of run("/app", {}, undefined, web)) break;
    expect(early.close).toHaveBeenCalled();
  });
});
