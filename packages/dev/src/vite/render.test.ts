import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { BuildOptions } from "./build";
import type { Kept } from "./modules";
import type { Rendered } from "@expressive/web/shell";
import { Web } from "@expressive/web/web";
import { launch as start } from "./render";

const launch = (root: string, options?: BuildOptions, kept?: Kept) => start(root, options, kept, Web.new());

const PACKAGES = fileURLToPath(new URL("../../../", import.meta.url));
const CONFIG = `export default {
  resolve: {
    alias: [
      { find: /^@expressive\\/([^/]+)$/, replacement: ${JSON.stringify(PACKAGES)} + "$1/src" },
      { find: /^@expressive\\/([^/]+)\\/(.+)$/, replacement: ${JSON.stringify(PACKAGES)} + "$1/src/$2" },
    ],
  },
};
`;

const output = async (page: Promise<unknown>) => ((await page) as { output: Rendered }).output;
const html = async (page: Promise<unknown>) => (await output(page)).html;

describe("launch", { timeout: 30_000 }, () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
  });

  function project(files: Record<string, string>) {
    const root = mkdtempSync(join(tmpdir(), "prerender-"));
    dirs.push(root);

    for (const [file, source] of Object.entries({ "vite.config.mjs": CONFIG, ...files })) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), source);
    }

    return root;
  }

  it("will not take the copy of the renderer that read the routes for a duplicate", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const root = project({ "app/index.tsx": `import { style } from "@expressive/web"; export default style(() => <p>home</p>, { color: "teal" });` });

    delete (globalThis as Record<symbol, unknown>)[Symbol.for("@expressive/jsx")];

    const kept: Kept = [];
    const { close } = await launch(root, {}, kept);

    expect(kept).toHaveLength(1);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
    close();
  });

  it("will render a routed page at its path with the rules and head elements it used", async () => {
    const root = project({
      "app/index.tsx": `
        import { Route, style } from "@expressive/web";
        function Frame(props) { return <main><title>Site</title>{props.children}</main>; }
        style(Frame, { color: "teal" });
        export default class Site extends Route { Frame(props) { return <Frame>{props.children}</Frame>; } Index() { return <h1>home</h1>; } }
      `,
      "app/(about).tsx": `export default () => <h2>about</h2>;`,
      "app/(blog)/[slug].tsx": `
        import { Route } from "@expressive/dev";
        export default class Blog extends Route {
          slug = "";
          static paths = async () => ["/blog/a", "/blog/b"];
          render() { return <h3>{this.slug}</h3>; }
        }
      `,
    });
    const renderer = await launch(root);

    expect(await renderer.paths()).toEqual(["/", "/about", "/blog/a", "/blog/b"]);
    expect(await renderer.render("/blog/a")).toMatchObject({ files: ["app/(blog)/[slug].tsx"] });

    expect(await html(renderer.render("/blog/b"))).toContain("<h3>b</h3>");
    expect(await renderer.render("/about")).toMatchObject({ path: "/about", files: ["app/(about).tsx"] });

    const about = await output(renderer.render("/about"));

    expect(about.head).toBe("<title>Site</title>");
    expect(about.css).toMatch(/^\/\*0,-0\.5\*\/\.Frame-\w+\{color: teal;\}$/);
    expect(about.html).toMatch(/<main class="Frame-\w+">.*<h2>about<\/h2>.*<\/main>/);
    expect(about.html).not.toContain("<h1>");

    renderer.close();
    expect(existsSync(join(root, "dist", ".prerender"))).toBe(false);
  });

  it("will report where a page redirects", async () => {
    const root = project({
      "package.json": `{ "type": "commonjs" }`,
      "app/index.tsx": `export default () => <p>home</p>;`,
      "app/(old).tsx": `import { Redirect } from "@expressive/dev"; export default () => { throw new Redirect("/"); };`,
    });
    const renderer = await launch(root);

    expect(await renderer.render("/old")).toMatchObject({ path: "/" });
    expect(await renderer.render("/")).toMatchObject({ path: "/" });
    renderer.close();
  });

  it("will report decisions from self-gating routes and pages, apart from a path no route matches", async () => {
    const gate = (error: string) => `
      import { NotFound, Redirect, Route } from "@expressive/dev";
      export default class Gate extends Route { new() { throw ${error}; } render() { return <p>gated</p>; } }
    `;
    const root = project({
      "app/index.tsx": `export default () => <p>home</p>;`,
      "app/(signin).tsx": `export default () => <p>signin</p>;`,
      "app/(old).tsx": gate(`new Redirect("/signin")`),
      "app/(away).tsx": gate(`new Redirect("https://auth.example.com/login")`),
      "app/(gone).tsx": gate("new NotFound()"),
      "app/(leave).tsx": `import { Redirect } from "@expressive/dev"; export default () => { throw new Redirect("https://auth.example.com/login"); };`,
      "app/(lost).tsx": `import { NotFound } from "@expressive/dev"; export default () => { throw new NotFound(); };`,
    });
    const renderer = await launch(root);

    expect(await renderer.render("/old")).toMatchObject({ path: "/signin" });
    expect(await renderer.render("/away")).toBe("decided");
    expect(await renderer.render("/gone")).toBe("decided");
    expect(await renderer.render("/leave")).toBe("decided");
    expect(await renderer.render("/lost")).toBe("decided");
    expect(await renderer.render("/typo")).toBe("unmatched");
    renderer.close();
  });

  it("will render pages beside api/ calls and return null for one whose render or route class calls them", async () => {
    const root = project({
      "api/user.ts": `
        export async function user() { return "ada"; }
        export async function slugs() { return ["a"]; }
      `,
      "app/index.tsx": `
        import { Route } from "@expressive/dev";
        import { user } from "../api/user";
        export default class Home extends Route { render() { return <>{this.children}<Route as={() => <button onClick={() => user()}>home</button>} /></>; } }
      `,
      "app/(account).tsx": `
        import { Route } from "@expressive/dev";
        import { set } from "@expressive/mvc";
        import { user } from "../api/user";
        export default class Account extends Route { name = set(() => user()); render() { return <p>{this.name}</p>; } }
      `,
      "app/(caught).tsx": `
        import { Route } from "@expressive/dev";
        import { set } from "@expressive/mvc";
        import { user } from "../api/user";
        export default class Caught extends Route { name = set(() => user()); catch() {} render() { return <p>{this.name}</p>; } }
      `,
      "app/(later).tsx": `
        import { Route } from "@expressive/dev";
        import { user } from "../api/user";
        export default class Later extends Route { new() { user(); } render() { return <p>later</p>; } }
      `,
      "app/(timer).tsx": `
        import { Route } from "@expressive/dev";
        import { user } from "../api/user";
        export default class Timer extends Route { new() { globalThis.timerRendered.then(() => { user(); }); } render() { return <p>timer</p>; } }
      `,
      "app/(guarded).tsx": `
        import { Route } from "@expressive/dev";
        import { user } from "../api/user";
        export default class Guard extends Route { protected async new() { await user(); } render() { return <p>guarded</p>; } }
      `,
      "app/(broke).tsx": `export default () => { throw new Error("broke"); };`,
      "app/(blog)/[slug].tsx": `
        import { Route } from "@expressive/dev";
        import { slugs } from "../../api/user";
        export default class Post extends Route { slug = ""; static paths = () => slugs(); render() { return <p>post</p>; } }
      `,
    });
    const renderer = await launch(root);
    let rendered!: () => void;

    (globalThis as any).timerRendered = new Promise<void>(resolve => (rendered = resolve));

    expect(await renderer.paths()).toEqual(["/", "/account", "/broke", "/caught", "/guarded", "/later", "/timer"]);
    expect(await html(renderer.render("/"))).toContain("home</button>");
    expect(await renderer.render("/account")).toBeNull();
    expect(await renderer.render("/caught")).toBeNull();
    expect(await renderer.render("/later")).toBeNull();
    expect(await html(renderer.render("/timer"))).toContain("<p>timer</p>");
    expect(await renderer.render("/guarded")).toBeNull();
    await expect(renderer.render("/broke")).rejects.toThrow("broke");
    rendered();
    await (globalThis as any).timerRendered;
    delete (globalThis as any).timerRendered;
    renderer.close();
  });

  it("will render a page importing an api/ route's calls, and return null for one whose render calls them", async () => {
    const root = project({
      "api/account.ts": `
        export class Taken extends Error {}
        export async function user() { return "ada"; }
      `,
      "app/index.tsx": `
        import { user, Taken } from "../api/account";
        export default () => <button onClick={() => user()}>{Taken.name}</button>;
      `,
      "app/(account).tsx": `
        import { Route } from "@expressive/dev";
        import { set } from "@expressive/mvc";
        import { user } from "../api/account";
        export default class Account extends Route { name = set(() => user()); render() { return <p>{this.name}</p>; } }
      `,
    });
    const renderer = await launch(root);

    expect(await html(renderer.render("/"))).toContain("Taken</button>");
    expect(await renderer.render("/account")).toBeNull();
    renderer.close();
  });

  it("will render a page importing a remote class through its package's rpc-runtime, and return null for one whose render awaits it", async () => {
    const root = project({
      "node_modules/store/package.json": `{ "name": "store", "type": "module", "exports": { ".": "./index.js", "./rpc-runtime": "./rpc-runtime.js" } }`,
      "node_modules/store/index.js": "throw new Error('server entry loaded');",
      "node_modules/store/rpc-runtime.js": "export class Table { static client(_, send) { return class extends this { static kind = 'client'; static all = () => send({}); }; } }",
      "api/notes.ts": `
        import { Table } from "store";
        export class Note extends Table {}
      `,
      "app/index.tsx": `
        import { Note } from "../api/notes";
        class Shown extends Note {}
        export default () => <button onClick={() => Shown.all()}>{Shown.kind}</button>;
      `,
      "app/(notes).tsx": `
        import { Route } from "@expressive/dev";
        import { set } from "@expressive/mvc";
        import { Note } from "../api/notes";
        export default class Notes extends Route { rows = set(() => Note.all()); render() { return <p>{String(this.rows)}</p>; } }
      `,
    });
    const renderer = await launch(root);

    expect(await html(renderer.render("/"))).toContain("client</button>");
    expect(await renderer.render("/notes")).toBeNull();
    renderer.close();
  });

  it("will reject a page whose root route fails a required field", async () => {
    const root = project({
      "app/index.tsx": `
        import { Route } from "@expressive/dev";
        import { set } from "@expressive/mvc";
        export default class Session extends Route { user = set(async () => { throw new Error("no session"); }, true); render() { return <p>home {this.user}</p>; } }
      `,
    });
    const renderer = await launch(root);

    await expect(renderer.render("/")).rejects.toThrow("no session");
    renderer.close();
  });

  it("will render a route class on the server", async () => {
    const renderer = await launch(project({
      "app/index.tsx": `import { Route } from "@expressive/dev"; export default class Session extends Route { name = "ready"; render() { return <p>{this.name}</p>; } }`,
    }));
    expect(await html(renderer.render("/"))).toContain("<p>ready</p>");
    renderer.close();
  });

  it("will fail before rendering when a required field rejects", async () => {
    const root = project({
      "app/(home)/index.tsx": `
        import { Route } from "@expressive/dev";
        import { set } from "@expressive/mvc";
        export default class Session extends Route {
          ready = set(async () => {
            await new Promise(resolve => (globalThis.failLate = resolve));
            throw new Error("guard failed");
          }, true);
          render() { return <p>home {this.ready}</p>; }
        }
      `,
      "app/(about).tsx": `export default () => <p>about</p>;`,
    });
    const renderer = await launch(root);

    const pending = renderer.render("/home");
    await vi.waitFor(() => expect((globalThis as any).failLate).toBeTypeOf("function"));
    (globalThis as any).failLate();
    await expect(pending).rejects.toThrow("guard failed");
    expect(await html(renderer.render("/about"))).toContain("<p>about</p>");

    renderer.close();
    delete (globalThis as any).failLate;
  });

  it("will render a single-file app at its root", async () => {
    const renderer = await launch(project({ "app.tsx": `export default () => <p>solo</p>;` }));

    expect(await renderer.paths()).toEqual(["/"]);
    expect(await html(renderer.render("/"))).toContain("<p>solo</p>");
    renderer.close();
  });

  it("will render what surrounds every page alone, never running one", async () => {
    const LAYOUT = (body: string) => `<html lang="en"><head><title>Site</title></head><body>${body}</body></html>`;
    const document = async (files: Record<string, string>) => {
      const renderer = await launch(project(files));

      try {
        return (await renderer.document()) as Rendered | undefined;
      } finally {
        renderer.close();
      }
    };
    const root = (body: string) => `
      import { Route } from "@expressive/dev";
      import { set } from "@expressive/mvc";
      import { user } from "../api/user";
      export default class Site extends Route { ${body} }
    `;
    const files = { "api/user.ts": `export async function user() { return "ada"; }`, "app/(about).tsx": `export default () => { throw new Error("ran"); };` };
    const shell = { html: ' lang="en"', body: "", head: "" };

    const [routed, alone, page, server, broken] = await Promise.all([
      document({ ...files, "app/index.tsx": root(`Frame({ children }) { return ${LAYOUT("{children}")}; } Index() { throw new Error("ran"); }`) }),
      document({ "app.tsx": `const Page = () => { throw new Error("ran"); }; export default () => ${LAYOUT("<Page />")};` }),
      document({ "app/index.tsx": `export default () => ${LAYOUT("home")};`, "app/(about).tsx": `export default () => <p>about</p>;` }),
      document({ ...files, "app/index.tsx": root(`me = set(() => user()); Frame() { return ${LAYOUT("").replace("Site", "{this.me}")}; }`) }).catch(error => error),
      document({ ...files, "app/index.tsx": root(`Frame() { throw new Error("no window"); }`) }).catch(error => error),
    ]);

    expect(routed).toMatchObject({ head: "<title>Site</title>", shell });
    expect(alone).toMatchObject({ head: "<title>Site</title>", shell });
    expect(page).toBeUndefined();
    expect(server).toEqual(new Error("Remote calls do not run at build."));
    expect(broken).toEqual(new Error("no window"));
  });

  it("will clean up if the bundle fails to build", async () => {
    const root = project({ "app.tsx": `export default () => <p>{</p>;` });

    await expect(launch(root)).rejects.toThrow();
    expect(existsSync(join(root, "dist", ".prerender"))).toBe(false);
  });
});
