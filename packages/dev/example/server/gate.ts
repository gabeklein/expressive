import { Model } from "@expressive/mvc";
import { Current } from "@expressive/dev/server";

export class Gate extends Model {
  name = "";

  protected async new() {
    await new Promise(resolve => setTimeout(resolve, 100));

    this.name = Current.get().cookies.gate!;
  }
}
