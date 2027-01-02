import { arg, flag, main, opt } from "@expressive/cli";
import { Model } from "@expressive/mvc";

class Greet extends Model {
  static help = "Say hello.";

  name = arg({ required: true, help: "who to greet" });
  times = opt({ short: "n", default: 1, help: "how often" });
  loud = flag({ help: "in capitals" });

  run() {
    const line = `Hello, ${this.name}!`;

    for (let i = 0; i < this.times; i++)
      console.log(this.loud ? line.toUpperCase() : line);
  }
}

export default main(import.meta, Greet);
