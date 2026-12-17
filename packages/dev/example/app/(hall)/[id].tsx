import { Link, Route } from "@expressive/dev";
import { set } from "@expressive/mvc";

export default class Hall extends Route {
  id = "";
  seen = set(async () => {
    await new Promise(done => setTimeout(done, 200));
    return this.id;
  }, true);

  render() {
    return (
      <>
        <h1>Hall {this.id} of {this.seen}</h1>
        <Link to="/hall/2">Hall 2</Link>
      </>
    );
  }
}
