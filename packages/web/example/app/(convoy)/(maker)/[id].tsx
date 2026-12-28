import { Route } from "@expressive/web";

export default class Maker extends Route {
  id = "";

  render() {
    return <h1>Maker {this.id}</h1>;
  }
}
