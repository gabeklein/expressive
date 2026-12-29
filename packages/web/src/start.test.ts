// @vitest-environment happy-dom

import { describe, expect, it, vi } from "vitest";

const dom = vi.hoisted(() => ({ hydrate: vi.fn(), render: vi.fn() }));

vi.mock("@expressive/dom", async importOriginal => ({ ...(await importOriginal<object>()), ...dom }));

import { start } from "./start";

const APP = expect.objectContaining({ type: expect.any(Function) });

describe("start", () => {
  const App = () => null;
  const boot = (preload?: (files: string[]) => Promise<unknown>) => {
    vi.clearAllMocks();
    start(App, preload);

    return dom;
  };

  const page = (path: string, head: string, body: string) => {
    history.replaceState(null, "", path);
    document.head.innerHTML = head;
    document.body.innerHTML = body;
  };

  it("will render into an empty root", () => {
    page("/", "", `<div id="root"></div>`);

    const { hydrate, render } = boot();

    expect(render).toHaveBeenCalledWith(APP, document.getElementById("root"));
    expect(hydrate).not.toHaveBeenCalled();
  });

  it("will throw without a root", () => {
    page("/", "", "");

    expect(() => boot()).toThrow("Missing #root element");
  });

  it("will hydrate a root prerendered for this path, unmarking what it adopts", () => {
    page("/about/", `<title data-prerender>About</title><title>Shell</title>`, `<div id="root" data-prerender="/about"><h1>About</h1></div>`);

    const { hydrate, render } = boot();

    expect(hydrate).toHaveBeenCalledWith(APP, document.getElementById("root"));
    expect(render).not.toHaveBeenCalled();
    expect(document.head.innerHTML).toBe("<title>About</title><title>Shell</title>");
    expect(document.getElementById("root")!.hasAttribute("data-prerender")).toBe(false);
  });

  it("will hydrate once the files its render used have loaded", async () => {
    page("/about", "", `<div id="root" data-prerender="/about" data-prerender-load='["app/(about).tsx","app/a,b.mdx"]'><h1>About</h1></div>`);

    let done!: () => void;
    const loaded = new Promise<void>(resolve => (done = resolve));
    const preload = vi.fn(() => loaded);
    const { hydrate } = boot(preload);

    expect(preload).toHaveBeenCalledWith(["app/(about).tsx", "app/a,b.mdx"]);
    expect(document.getElementById("root")!.hasAttribute("data-prerender-load")).toBe(false);
    expect(hydrate).not.toHaveBeenCalled();

    done();
    await loaded;

    expect(hydrate).toHaveBeenCalledWith(APP, document.getElementById("root"));
  });

  it("will render a routed app without preloading where nothing was prerendered for it", () => {
    page("/blog/three", "", `<div id="root" data-prerender="/" data-prerender-load='["app/index.tsx"]'><h1>Home</h1></div>`);

    const preload = vi.fn(async () => {});
    const { render } = boot(preload);

    expect(preload).not.toHaveBeenCalled();
    expect(render).toHaveBeenCalledWith(APP, document.getElementById("root"));
  });

  it("will hydrate a path the browser reports encoded", () => {
    page("/blog/a b", "", `<div id="root" data-prerender="/blog/a%20b"><h1>a b</h1></div>`);

    expect(boot().hydrate).toHaveBeenCalled();
  });

  it("will render over a root prerendered for another path, dropping its head", () => {
    page("/blog/three", `<title data-prerender>Home</title><style data-prerender></style><title>Shell</title>`, `<div id="root" data-prerender="/"><h1>Home</h1></div>`);

    const { hydrate, render } = boot();

    expect(render).toHaveBeenCalledWith(APP, document.getElementById("root"));
    expect(hydrate).not.toHaveBeenCalled();
    expect(document.head.innerHTML).toBe("<title>Shell</title>");
    expect(document.getElementById("root")!.hasAttribute("data-prerender")).toBe(false);
  });

  it("will put back the shell's tags the page replaced, once it takes over", async () => {
    const body = (path: string) => `<div id="root" data-prerender="${path}" data-prerender-head="<title>Shell</title>"><h1>Home</h1></div>`;

    page("/", `<title data-prerender>Home</title>`, body("/"));

    const { hydrate } = boot(async () => {});

    expect(document.head.innerHTML).toBe("<title>Home</title>");
    await vi.waitFor(() => expect(hydrate).toHaveBeenCalled());
    expect(document.head.innerHTML).toBe("<title>Home</title><title>Shell</title>");
    expect(document.getElementById("root")!.hasAttribute("data-prerender-head")).toBe(false);

    page("/other", `<title data-prerender>Home</title>`, body("/"));
    boot();
    expect(document.head.innerHTML).toBe("<title>Shell</title>");
  });

  it("will preload nothing for a mark that isn't a list", async () => {
    page("/", "", `<div id="root" data-prerender="/" data-prerender-load="["></div>`);

    const preload = vi.fn(async () => {});
    const { hydrate } = boot(preload);

    expect(preload).toHaveBeenCalledWith([]);
    await vi.waitFor(() => expect(hydrate).toHaveBeenCalled());
  });
});
