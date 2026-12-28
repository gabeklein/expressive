import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Page } from "@expressive/dev/command";
import { prerender } from "./prerender";

const SHELL = `<html><head><title>Shell</title></head><body><div id="root"></div></body></html>`;

let dir: string;
let warn: ReturnType<typeof vi.spyOn>;
let log: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pages-"));
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  log = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const at = (path: string, html = path): Page => ({ path, files: [], output: { html, css: "", head: "" } });
const read = (path: string) => readFileSync(join(dir, path, "index.html"), "utf8");
const write = (pages: Page[], shell = SHELL) => {
  writeFileSync(join(dir, "index.html"), shell);
  return prerender(dir, async function* () { yield* pages; });
};

it("will write each page into its decoded folder and keep the shell as 200.html", async () => {
  await write([at("/"), at("/docs/intro"), at("/blog/a%20b"), at("/blog/caf%C3%A9")]);

  expect(readFileSync(join(dir, "200.html"), "utf8")).toBe(SHELL);
  expect(read("")).toContain(`<div id="root" data-prerender="/">/</div>`);
  expect(read("docs/intro")).toContain(">/docs/intro</div>");
  expect(read("blog/a b")).toContain(`data-prerender="/blog/a%20b"`);
  expect(read("blog/café")).toContain(">/blog/caf%C3%A9</div>");
  expect(warn).not.toHaveBeenCalled();
  expect(log).toHaveBeenCalledWith("Prerendered 4 pages.");
});

it("will summarize pages left to the browser", async () => {
  const left = (path: string, left: Page["left"]): Page => ({ path, files: [], left });

  await write([at("/"), left("/a", "server"), left("/b", "redirect")]);
  expect(log).toHaveBeenLastCalledWith("Prerendered 1 page - 1 needs the server and renders in the browser - 1 redirect or not-found page renders in the browser.");

  await write([left("/a", "server"), left("/b", "server"), left("/c", "redirect"), left("/d", "redirect")]);
  expect(log).toHaveBeenLastCalledWith("Prerendered 0 pages - 2 need the server and render in the browser - 2 redirect or not-found pages render in the browser.");
  expect(warn).not.toHaveBeenCalled();
});

it("will warn for a page that is empty or can't be written, and go on", async () => {
  await write([at("/b", "<!--fragment--> <!--/fragment-->"), at("/200.html/x"), at("/c")]);

  expect(warn.mock.calls.map(([message]: unknown[]) => message)).toEqual(["/b rendered nothing at build - left to the client.", expect.stringMatching(/^\/200\.html\/x was not prerendered: /)]);
  expect(readdirSync(dir).sort()).toEqual(["200.html", "c", "index.html"]);
  expect(log).toHaveBeenCalledWith("Prerendered 1 page.");
});

it("will warn and render nothing where the shell has no head or no empty root", async () => {
  const pages = vi.fn();

  for (const shell of [`<html><head></head><body><div data-id="root"></div></body></html>`, `<html><body><div id="root"></div></body></html>`]) {
    writeFileSync(join(dir, "index.html"), shell);
    await prerender(dir, pages);
    expect(warn).toHaveBeenLastCalledWith(`Prerendering failed - every page renders in the browser: Prerendering needs a <head> and an empty <div id="root"> in the shell.`);
  }

  expect(pages).not.toHaveBeenCalled();
  expect(readdirSync(dir)).toEqual(["index.html"]);
});

it("will warn and leave every page to the browser if none can be rendered", async () => {
  writeFileSync(join(dir, "index.html"), SHELL);
  await prerender(dir, async function* () { throw new Error("window is not defined"); });

  expect(warn).toHaveBeenCalledWith("Prerendering failed - every page renders in the browser: window is not defined");
  expect(log).not.toHaveBeenCalled();
});
