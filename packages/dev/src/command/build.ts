import { flag } from "@expressive/cli";
import { get, Model } from "@expressive/mvc";

import Dev, { onePlatform } from "./dev";

const EXITS = Symbol.for("@expressive/cli#exits");

export default class Build extends Model {
  /** Has the bin exit when this is done, as a page's module can leave a timer running. */
  [EXITS] = true;

  dev = get(Dev);

  pretty = flag({ help: "skip minifying the client and keep filenames stable - for reading or diffing output" });

  env = flag({ default: true, help: "skip copying .env files into process.env, here and at the built server's boot - env still reads them" });

  async run() {
    onePlatform();

    const { build } = await import("../vite/build");

    this[EXITS] = await build(process.cwd(), { pretty: this.pretty, env: this.env }, this.dev.platform);
  }
}
