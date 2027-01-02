import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { createInterface } from "node:readline";

const SCOPE = "node_modules/@expressive";
const MVC = "mvc/skills/expressive-mvc/SKILL.md";
const APP = "web/skills/expressive-web/app.md";
const POINTER = /@expressive\/[^/\s]+\/skills/;
const WAIT = 30_000;

/** Offer to note in AGENTS.md where the installed guides for agents are, or with no terminal print which to read. `cacheDir` keeps a no. */
export async function offerGuides(root: string, cacheDir: string): Promise<void> {
  if (process.env.CI) return;

  const above = parents(root);
  const folders = above.slice(0, above.findIndex(dir => existsSync(join(dir, ".git"))) + 1 || 1);
  const holding = (guide: string) => above.find(dir => existsSync(join(dir, SCOPE, guide)));
  const mvc = holding(MVC);
  const web = holding(APP);

  if (!mvc || pointed(folders)) return;

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    const guide = web ? join(web, SCOPE, APP) : join(mvc, SCOPE, MVC);

    console.log(`\n  Coding agents: read ${path(root, guide)} before working on this project.`);
    return;
  }

  const declined = join(cacheDir, "no-agent-guides");

  if (existsSync(declined)) return;

  const found = ["AGENTS.md", "CLAUDE.md"].flatMap(name => folders.map(dir => join(dir, name))).find(file => existsSync(file));
  const file = found ?? join(root, "AGENTS.md");
  const name = path(root, found ? realpathSync(found) : file);
  const offer = found ? `Add a note to ${name}` : `Create ${name} with a note`;
  const reply = await ask(`\n  Expressive ships guides for coding agents, which don't look in node_modules unprompted.\n  ${offer} saying where they are? (y/N) `);

  if (/^y(es)?$/i.test(reply)) {
    const lines = note(dirname(file), mvc, web);

    try {
      append(file, lines);
      console.log(`  ${found ? "Updated" : "Created"} ${name}.`);
    } catch (error) {
      console.log(`  Could not write ${name}: ${(error as Error).message}\n  To add it yourself:\n\n${lines.join("\n")}\n`);
    }
  } else if (/^(no?)?$/i.test(reply)) {
    try {
      mkdirSync(cacheDir, { recursive: true });
      writeFileSync(declined, "");
      console.log("  Left as it is. This project won't be asked again.");
    } catch (error) {
      console.log(`  Left as it is, to be asked again: ${(error as Error).message}`);
    }
  } else console.log("  Skipped. The next start asks again.");
}

const parents = (dir: string): string[] => (dir === dirname(dir) ? [dir] : [dir, ...parents(dirname(dir))]);

const path = (from: string, to: string) => relative(from, to).split(sep).join("/");

const read = (file: string) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
};

function pointed(folders: string[]) {
  const installed = [...folders, homedir()].some(dir => [".agents", ".claude"].some(agent => existsSync(join(dir, agent, "skills/expressive/SKILL.md"))));

  return installed || folders.some(dir => ["AGENTS.md", "CLAUDE.md"].some(name => POINTER.test(read(join(dir, name)))));
}

/** The lines the docs give, in `website/app/(mvc)/getting-started.mdx`, with paths from `dir`. */
function note(dir: string, mvc: string, web?: string) {
  const app = web === mvc ? "`app.md` in `expressive-web`" : web && `\`${path(dir, join(web, SCOPE, APP))}\``;
  const lines = [
    "Before working with an `@expressive/*` package, read its skill at",
    `\`${path(dir, join(mvc, SCOPE, "<pkg>/skills/expressive-<pkg>/SKILL.md"))}\` - \`expressive-mvc\` first.`,
  ];

  return app ? [...lines, `For an app on \`@expressive/web\`, read ${app} alone instead.`] : lines;
}

function append(file: string, lines: string[]) {
  const before = read(file);
  const end = before.includes("\r\n") ? "\r\n" : "\n";
  const gap = before && (before.endsWith("\n") ? end : end + end);

  appendFileSync(file, gap + lines.map(line => line + end).join(""));
}

/** What is typed at `question`, or `"?"` with no answer in time. Not a raw terminal, so Ctrl+C stays a signal. */
function ask(question: string) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout, terminal: false });

  return new Promise<string>(resolve => {
    const late = setTimeout(() => {
      console.log();
      prompt.close();
    }, WAIT);

    prompt.once("close", () => {
      clearTimeout(late);
      resolve("?");
    });

    prompt.question(question, answer => {
      resolve(answer.trim());
      prompt.close();
    });
  });
}
