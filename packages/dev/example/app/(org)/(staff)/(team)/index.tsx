import { Route } from "@expressive/dev";

export default class Team extends Route {
  params = { id: "" };

  protected Default() {
    return <h1>Team {this.params.id}</h1>;
  }
}
