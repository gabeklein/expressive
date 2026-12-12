import { Route } from "@expressive/dev";

export default class Convoy extends Route {
  params = { id: "" };

  render() {
    return <h1>Convoy {this.params.id}</h1>;
  }
}
