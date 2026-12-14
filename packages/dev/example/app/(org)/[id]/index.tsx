import { Route } from "@expressive/dev";

export default class Org extends Route {
  /** The organisation's id. */
  id = "";

  protected Index() {
    return <h1>Org {this.id}</h1>;
  }
}
