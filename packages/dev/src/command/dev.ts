import { add, cmd, flag, opt } from "@expressive/cli";
import { Model } from "@expressive/mvc";

import type { Platform } from "../platform";

const registered = new Set<Model.Type<Platform>>();

/** Throws where packages registered more than one platform. */
export function onePlatform() {
  const names = [...registered].map(({ name }) => name).sort();

  if (names.length > 1) throw new Error(`${names.join(" and ")} each show an app's pages - a project takes one platform, so remove the other packages.`);
}

/** `expressive dev`, with `build` below it. Unstable, as `Platform` is. */
export default class Dev extends Model {
  static help = "Run the app - Vite with HMR. Use `dev build` for production.";

  /**
   * Show an app's pages with `Type`, its options and commands added to `expressive dev`.
   *
   * Call it from a package's command file, never from a module an app imports.
   * A project takes one platform: with a second class, `dev` and `dev build` fail. The same one again does nothing.
   */
  static for(Type: Model.Type<Platform>) {
    registered.add(Type);
  }

  platform?: Platform = registered.size ? add([...registered][0]) : undefined;

  port = opt({ short: "p", type: "number", valid: n => Number.isInteger(n) && n >= 0 && n <= 65535, help: "port to listen on - over index.ts's port and Vite's" });

  inspect = flag({ default: true, help: "skip the /__inspect relay agents use to read and drive the app" });

  env = flag({ default: true, help: "skip copying .env files into process.env - env still reads them" });

  build = cmd({
    lazy: () => import("./build"),
    help: "Build for production - dist/server/index.js, and dist/client for the files it serves.",
  });

  async run() {
    onePlatform();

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
