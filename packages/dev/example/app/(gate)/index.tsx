import { Route } from "@expressive/dev";
import { set } from "@expressive/mvc";

import { welcome } from "../../api/gate";

export default class Gate extends Route {
  name = set(() => welcome(), true);

  render() {
    return (
      <>
        <h1>Gate</h1>
        <p>Welcome, {this.name}</p>
      </>
    );
  }
}
