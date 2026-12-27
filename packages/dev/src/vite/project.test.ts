// @vitest-environment happy-dom

import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { bootstrap, ensureBootstrap, prerenderEntry, hasPages, resolveProject } from "./project";

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "project-"));

  for (const [file, source] of Object.entries(files)) {
    mkdirSync(join(root, file, ".."), { recursive: true });
    writeFileSync(join(root, file), source);
  }

  return root;
}

describe("resolveProject", () => {
  it("will find a single-file app with an index.ts and index.html", () => {
    const root = project({ "src/app.tsx": "", "index.ts": "", "index.html": "" });

    expect(resolveProject(root)).toEqual({
      root,
      appPath: join(root, "src/app.tsx"),
      configPath: join(root, "index.ts"),
      htmlPath: join(root, "index.html"),
    });
  });

  it("will throw if app/ and app.tsx both exist", () => {
    expect(() => resolveProject(project({ "app/index.tsx": "", "app.tsx": "" }))).toThrow("pick routed mode or single-file");
  });

  it("will throw if app.tsx and src/app.tsx both exist", () => {
    expect(() => resolveProject(project({ "app.tsx": "", "src/app.tsx": "" }))).toThrow("pick one");
  });

  it("will throw if there is no app", () => {
    expect(() => resolveProject(project({}))).toThrow("Missing app.tsx");
  });

  it("will take api/ alone, without pages", () => {
    const found = resolveProject(project({ "api/(health).ts": "" }));

    expect(found.appPath).toBeUndefined();
    expect(hasPages(found)).toBe(false);
  });

  it("will throw if index.html has no app", () => {
    expect(() => resolveProject(project({ "api/(health).ts": "", "index.html": "" }))).toThrow("Found index.html but no app");
  });
});

describe("ensureBootstrap", () => {
  it("will add the root and script before </body>", () => {
    const html = ensureBootstrap("<html><body></body></html>");

    expect(html).toMatch(/<div id="root"><\/div>\n\s+<script type="module" src="\/\.expressive\/main\.tsx"><\/script>\n\s+<\/body>/);
  });

  it("will append both to a shell without </body>", () => {
    expect(ensureBootstrap("<p></p>")).toBe(
      `<p></p>\n<div id="root"></div>\n\n<script type="module" src="/.expressive/main.tsx"></script>\n`
    );
  });

  it("will keep a shell that already bootstraps", () => {
    const html = `<div id='root'></div><script type="module" src="/.expressive/main.tsx"></script>`;

    expect(ensureBootstrap(html)).toBe(html);
  });
});

describe("bootstrap", () => {
  const boot = (routes?: object) => {
    const hydrate = vi.fn();
    const render = vi.fn();
    const body = bootstrap("./app", !!routes).replace(/^import .*$/gm, "");

    new Function("hydrate", "render", "jsx", routes ? "routes" : "App", body)(hydrate, render, () => "app", routes);

    return { hydrate, render };
  };

  const page = (path: string, head: string, body: string) => {
    history.replaceState(null, "", path);
    document.head.innerHTML = head;
    document.body.innerHTML = body;
  };

  it("will render into an empty root", () => {
    page("/", "", `<div id="root"></div>`);

    const { hydrate, render } = boot();

    expect(render).toHaveBeenCalledWith("app", document.getElementById("root"));
    expect(hydrate).not.toHaveBeenCalled();
  });

  it("will throw without a root", () => {
    page("/", "", "");

    expect(boot).toThrow("Missing #root element");
  });

  it("will hydrate a root prerendered for this path, unmarking what it adopts", () => {
    page("/about/", `<title data-prerender>About</title><title>Shell</title>`, `<div id="root" data-prerender="/about"><h1>About</h1></div>`);

    const { hydrate, render } = boot();

    expect(hydrate).toHaveBeenCalledWith("app", document.getElementById("root"));
    expect(render).not.toHaveBeenCalled();
    expect(document.head.innerHTML).toBe("<title>About</title><title>Shell</title>");
    expect(document.getElementById("root")!.hasAttribute("data-prerender")).toBe(false);
  });

  it("will hydrate once the files its render used have loaded", async () => {
    page("/about", "", `<div id="root" data-prerender="/about" data-prerender-load='["app/(about).tsx","app/a,b.mdx"]'><h1>About</h1></div>`);

    let done!: () => void;
    const loaded = new Promise<void>(resolve => (done = resolve));
    const preload = vi.fn(() => loaded);
    const { hydrate } = boot({ preload });

    expect(preload).toHaveBeenCalledWith(["app/(about).tsx", "app/a,b.mdx"]);
    expect(document.getElementById("root")!.hasAttribute("data-prerender-load")).toBe(false);
    expect(hydrate).not.toHaveBeenCalled();

    done();
    await loaded;

    expect(hydrate).toHaveBeenCalledWith("app", document.getElementById("root"));
  });

  it("will render a routed app without preloading where nothing was prerendered for it", () => {
    page("/blog/three", "", `<div id="root" data-prerender="/" data-prerender-load='["app/index.tsx"]'><h1>Home</h1></div>`);

    const preload = vi.fn();
    const { render } = boot({ preload });

    expect(preload).not.toHaveBeenCalled();
    expect(render).toHaveBeenCalledWith("app", document.getElementById("root"));
  });

  it("will hydrate a path the browser reports encoded", () => {
    page("/blog/a b", "", `<div id="root" data-prerender="/blog/a%20b"><h1>a b</h1></div>`);

    expect(boot().hydrate).toHaveBeenCalled();
  });

  it("will render over a root prerendered for another path, dropping its head", () => {
    page("/blog/three", `<title data-prerender>Home</title><style data-prerender></style><title>Shell</title>`, `<div id="root" data-prerender="/"><h1>Home</h1></div>`);

    const { hydrate, render } = boot();

    expect(render).toHaveBeenCalledWith("app", document.getElementById("root"));
    expect(hydrate).not.toHaveBeenCalled();
    expect(document.head.innerHTML).toBe("<title>Shell</title>");
    expect(document.getElementById("root")!.hasAttribute("data-prerender")).toBe(false);
  });
});

describe("prerenderEntry", () => {
  it("will list the static paths, then each module's static paths()", () => {
    const entry = prerenderEntry("./routes.tsx", ["/", "/about"], ["../app/(blog).tsx"], true);

    expect(entry).toContain(`import p0 from "../app/(blog).tsx";`);
    expect(entry).toContain(`const found = ["/","/about"];`);
    expect(entry).toContain("for (const list of [() => p0.paths()])");
    expect(entry).toContain(`renderToString(jsx(routes.default, { path }), { signal: abort.signal })`);
    expect(entry).toContain("files: [...(routes.used ?? [])]");
    expect(entry).toContain("[await scope.run(mark, list)].flat()");
    expect(prerenderEntry("./app.tsx", ["/"])).toContain(`renderToString(jsx(App, { path }), { signal: abort.signal })`);
  });
});
