import { add, cmd, flag, opt } from "@expressive/cli";
import { Model } from "@expressive/mvc";

import type { Platform } from "../platform";
import { Browser } from "../web";

let registered: Model.Type<Platform> | undefined;

/** `expressive dev`, with `build` below it. Unstable, as `Platform` is. */
export default class Dev extends Model {
  static help = "Run the app - Vite with HMR. Use `dev build` for production.";

  /**
   * Show an app's pages with `Type`, its options and commands added to `expressive dev`.
   *
   * Call it from a package's command file, never from a module an app imports.
   * A project takes one platform: a second class throws, the same one again does nothing.
   */
  static platform(Type: Model.Type<Platform>) {
    if (registered && registered !== Type) throw new Error(`${registered.name} and ${Type.name} both show an app's pages - a project takes one platform, so remove one's package.`);

    registered = Type;
  }

  platform: Platform = add(registered ?? Browser);

  port = opt({ short: "p", type: "number", valid: n => Number.isInteger(n) && n >= 0 && n <= 65535, help: "port to listen on - over index.ts's port and Vite's" });

  inspect = flag({ default: true, help: "skip the /__inspect relay agents use to read and drive the page" });

  env = flag({ default: true, help: "skip copying .env files into process.env - env still reads them" });

  build = cmd({
    lazy: () => import("./build"),
    help: "Build for production - dist/client (static app) and dist/server/index.js (node service).",
  });

  async run() {
    const { runDev } = await import("../vite/dev");

    await runDev(process.cwd(), { inspect: this.inspect, port: this.port, env: this.env }, this.platform);
  }
}
