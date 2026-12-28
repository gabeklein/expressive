import { Route } from "@expressive/dev";

export default class Member extends Route {
  id = "";
  team = "";
  name = "";

  render() {
    return <h1>{this.name} of team {this.team} at {this.id}</h1>;
  }
}
