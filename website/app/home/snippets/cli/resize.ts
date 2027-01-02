import { args, main, opt } from "@expressive/cli";
import { Model } from "@expressive/mvc";
import { resize } from "./image.ts";

class Resize extends Model {
  static help = "Resize pictures.";

  files = args({
    type: "file",
    exists: true,
    min: 1,
    help: "pictures"
  });
  width = opt({
    short: "w",
    default: 800,
    valid: (n) => n > 0
  });

  async run() {
    for (const file of this.files)
      await resize(file, this.width);
  }
}

export default main(import.meta, Resize);
