import { Route } from "@expressive/web";

export default class Org extends Route {
  /** The organisation's id. */
  id = "";

  Index() {
    return <h1>Org {this.id}</h1>;
  }
}
