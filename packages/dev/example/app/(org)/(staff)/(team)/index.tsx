import { Route } from "@expressive/dev";

export default class Team extends Route {
  params = { id: "" };

  protected Index() {
    return <h1>Team {this.params.id}</h1>;
  }
}
