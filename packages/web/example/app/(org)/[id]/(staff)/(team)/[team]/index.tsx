import { Route } from "@expressive/web";

export default class Team extends Route {
  team = "";

  Index() {
    return <h1>Team {this.team}</h1>;
  }
}
