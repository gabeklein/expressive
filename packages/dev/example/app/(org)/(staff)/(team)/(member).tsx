import { Route } from "@expressive/dev";
import { get } from "@expressive/mvc";

import Org from "../..";
import Team from ".";

export default class Member extends Route {
  params = { name: "" };
  org = get(Org);
  team = get(Team);

  render() {
    return <h1>{this.params.name} of team {this.team.params.id} at {this.org.params.id}</h1>;
  }
}
