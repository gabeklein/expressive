import { Route } from "@expressive/dev";

export default class Team extends Route {
  team = "";

  protected Index() {
    return <h1>Team {this.team}</h1>;
  }
}
