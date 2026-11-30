import { Model } from "@expressive/mvc";

import { Params } from ".";

export default class Late extends Model {
  id = "";

  protected async new() {
    await null;
    this.id = Params.id;
  }
}

export function Page() {
  return <h1>Late {Late.get().id}</h1>;
}
