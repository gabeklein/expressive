import { Link, Route } from "@expressive/dev";

export default class Space extends Route {
  id = "lobby";

  render() {
    return (
      <>
        {this.children}
        <Route as={() => <><h1>Space {this.id.toUpperCase()}</h1><Link to="notes">Notes</Link></>} />
      </>
    );
  }
}
