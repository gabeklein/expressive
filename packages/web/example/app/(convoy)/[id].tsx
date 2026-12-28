import { Route } from "@expressive/dev";

export default class Convoy extends Route {
  id = "";

  render() {
    return <h1>Convoy {this.id}</h1>;
  }
}
