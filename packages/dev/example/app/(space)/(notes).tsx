import { get } from "@expressive/mvc";
import { Route } from "@expressive/dev";

import Space from ".";

export default class Notes extends Route {
  space = get(Space);

  render() {
    return <h1>Notes for {this.space.params.id}</h1>;
  }
}
