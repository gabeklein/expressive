import { Redirect, Route } from "@expressive/dev";

export default class Admin extends Route {
  protected new() {
    if (!globalThis.localStorage?.getItem("admin")) throw new Redirect("/");
  }

  render() {
    return <h1>Admin area</h1>;
  }
}
