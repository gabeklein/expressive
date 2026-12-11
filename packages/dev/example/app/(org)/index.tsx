import { Route } from "@expressive/dev";

export default class Org extends Route {
  params = {
    /** The organisation's id. */
    id: ""
  };

  protected Default() {
    return <h1>Org {this.params.id}</h1>;
  }
}
