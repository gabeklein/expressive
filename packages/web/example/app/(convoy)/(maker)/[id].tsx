import { Route } from "@expressive/dev";

export default class Maker extends Route {
  id = "";

  render() {
    return <h1>Maker {this.id}</h1>;
  }
}
