import { globSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import GithubSlugger from "github-slugger";
import type { Plugin } from "vite";

const ID = "virtual:docs-search";

export interface Passage {
  id: string;
  heading: string;
  text: string;
}

export interface Document {
  path: string;
  title: string;
  passages: Passage[];
}

interface Source extends Document {
  file: string;
}

const plain = (markdown: string) =>
  markdown
    .replace(/`([^`]*)`/g, "$1")
    .replace(/<\/?[A-Za-z][^>]*>/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(\||>|[-*] )/gm, " ")
    .replace(/[*_|]{1,3}|-{3,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function read(source: string): Pick<Document, "title" | "passages"> {
  const [, head = "", body = source] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source) ?? [];
  const title = /^title:\s*(.+)$/m.exec(head)?.[1].replace(/^(["'])(.*)\1$/, "$2") ?? "";
  const slugger = new GithubSlugger();
  const passages: Passage[] = [{ id: "", heading: "", text: "" }];

  for (const line of body.replace(/^```[\s\S]*?^```/gm, "").split("\n")) {
    const [, text] = /^#{1,6}\s+(.+)$/.exec(line) ?? [];

    if (text) {
      const heading = plain(text);
      passages.push({ id: slugger.slug(heading), heading, text: "" });
    } else passages.at(-1)!.text += line + "\n";
  }

  return { title, passages: passages.map(each => ({ ...each, text: plain(each.text) })).filter(({ id, text }) => id || text) };
}

/** The text of each page below `dir`, a passage per heading. */
export function documentsOf(dir: string, base: string): Source[] {
  return globSync("**/*.mdx", { cwd: dir }).sort().filter(file => !/(^|\/)_/.test(file)).map(file => {
    const path = [base, file.replace(/(^|\/)index\.mdx$/, "").replace(/\.mdx$/, "")].filter(Boolean).join("/");

    return { path, file: join(dir, file), ...read(readFileSync(join(dir, file), "utf8")) };
  });
}

/** Serves the text of the pages below `dir` as `virtual:docs-search`, a passage per heading. */
export function search({ dir, base }: { dir: string; base: string }): Plugin {
  let root = "";

  return {
    name: "docs-search",
    configResolved(config) {
      root = resolve(config.root, dir);
    },
    resolveId: id => (id === ID ? "\0" + ID : undefined),
    load(id) {
      if (id !== "\0" + ID) return;

      const documents = documentsOf(root, base).map(({ file, ...document }) => {
        this.addWatchFile(file);
        return document;
      });

      return `export default ${JSON.stringify(documents)};`;
    },
  };
}
