import { Link, Route } from "@expressive/dev";
import { set } from "@expressive/mvc";

export default class Hall extends Route {
  params = { id: "" };
  id = set(async () => {
    await new Promise(done => setTimeout(done, 200));
    return this.params.id;
  }, true);

  render() {
    return (
      <>
        <h1>Hall {this.params.id} of {this.id}</h1>
        <Link to="/hall/2">Hall 2</Link>
      </>
    );
  }
}
