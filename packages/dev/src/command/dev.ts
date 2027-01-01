import { readFileSync } from "node:fs";
import { add, cmd, flag, opt } from "@expressive/cli";
import { Model } from "@expressive/mvc";

import type { Platform } from "../platform";

const registered = new Set<Model.Type<Platform>>();

/** The platform registered - where a workspace holds several, the one `index.ts` imports from. An `api/` alone needs none. */
async function choose() {
  const [first, ...rest] = registered;

  if (!rest.length) return first && { default: first };

  const { hasPages, resolveProject } = await import("../vite/project");
  const { scanImports } = await import("../vite/scan");

  const project = resolveProject(process.cwd());
  const file = project.configPath;
  const imported = file ? await scanImports(readFileSync(file, "utf8"), file) : [];
  const platforms = new Map([...registered].map(Type => [nameOf(Type), Type]));
  const names = [...platforms.keys()].sort();
  const [name, ...others] = names.filter(name => imported.includes(name));

  if (name && !others.length) return { default: platforms.get(name)! };
  if (!name && !hasPages(project)) return;

  throw new Error(`${names.join(" and ")} are both installed, and index.ts ${name ? "imports from both" : "names neither"}. Import config from the one this app uses:

  import { config } from ${names.map(name => `"${name}"`).join("; // or ")}

  export default config({});`);
}

function nameOf(Type: Model.Type<Platform>) {
  const platform = new Type();
  const { name } = platform;

  platform.set(null);

  return name;
}

/** `expressive dev`, with `build` below it. Unstable, as `Platform` is. */
export default class Dev extends Model {
  static help = "Run the app - Vite with HMR. Use `dev build` for production.";

  /**
   * Show an app's pages with `Type`, its options and commands added to `expressive dev`.
   *
   * Call it from a package's command file, never from a module an app imports.
   * An app takes one platform. Where a workspace holds several, it is the one the app's `index.ts` imports from, as `config`; `dev` and `dev build` fail for pages if it names none. The same class again does nothing.
   */
  static for(Type: Model.Type<Platform>) {
    registered.add(Type);
  }

  platform?: Platform = add(choose);

  port = opt({ short: "p", type: "number", valid: n => Number.isInteger(n) && n >= 0 && n <= 65535, help: "port to listen on - over index.ts's port and Vite's" });

  inspect = flag({ default: true, help: "skip the /__inspect relay agents use to read and drive the app" });

  env = flag({ default: true, help: "skip copying .env files into process.env - env still reads them" });

  build = cmd({
    lazy: () => import("./build"),
    help: "Build for production - dist/server/index.js, and dist/client for the files it serves.",
  });

  async run() {
    const { platform, port, inspect, env } = this;

    if (platform?.dev) {
      const refused = [!inspect && "--no-inspect", !env && "--no-env"].filter(Boolean);

      if (refused.length) throw new Error(`${platform.name} runs its own dev server, which doesn't take ${refused.join(" or ")}.`);

      return platform.dev({ port });
    }

    const { runDev } = await import("../vite/dev");

    await runDev(process.cwd(), { inspect, port, env }, platform);
  }
}
