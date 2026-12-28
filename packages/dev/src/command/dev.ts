import { add, cmd, flag, opt } from "@expressive/cli";
import { Model } from "@expressive/mvc";

import type { Platform } from "../platform";
import { Browser } from "../web";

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

  platform: Platform = add([...registered][0] ?? Browser);

  port = opt({ short: "p", type: "number", valid: n => Number.isInteger(n) && n >= 0 && n <= 65535, help: "port to listen on - over index.ts's port and Vite's" });

  inspect = flag({ default: true, help: "skip the /__inspect relay agents use to read and drive the page" });

  env = flag({ default: true, help: "skip copying .env files into process.env - env still reads them" });

  build = cmd({
    lazy: () => import("./build"),
    help: "Build for production - dist/client (static app) and dist/server/index.js (node service).",
  });

  async run() {
    onePlatform();

    const { runDev } = await import("../vite/dev");

    await runDev(process.cwd(), { inspect: this.inspect, port: this.port, env: this.env }, this.platform);
  }
}
