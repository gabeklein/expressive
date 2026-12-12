import { Route } from "@expressive/dev";

export default class Maker extends Route {
  params = { id: "" };

  render() {
    return <h1>Maker {this.params.id}</h1>;
  }
}
