import { flag } from "@expressive/cli";
import { get, Model } from "@expressive/mvc";

import Dev, { onePlatform } from "./dev";

export default class Build extends Model {
  dev = get(Dev);

  pretty = flag({ help: "skip minifying the client and keep filenames stable - for reading or diffing output" });

  env = flag({ default: true, help: "skip copying .env files into process.env, here and at the built server's boot - env still reads them" });

  async run() {
    onePlatform();

    const { runBuild } = await import("../vite/build");

    await runBuild(process.cwd(), { pretty: this.pretty, env: this.env }, this.dev.platform);
  }
}
