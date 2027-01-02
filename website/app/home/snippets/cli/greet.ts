import { arg, main, opt } from "@expressive/cli";
import { Model } from "@expressive/mvc";

class Greet extends Model {
  static help = "Say hello.";

  name = arg({ required: true });
  times = opt({ short: "n", default: 1 });

  run() {
    for (let i = 0; i < this.times; i++)
      console.log(`Hello, ${this.name}!`);
  }
}

export default main(import.meta, Greet);
