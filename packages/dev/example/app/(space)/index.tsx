import { Link, Route } from "@expressive/dev";

export default class Space extends Route {
  params = { id: "lobby" };

  render() {
    return (
      <>
        {this.children}
        <Route as={() => <><h1>Space {this.params.id.toUpperCase()}</h1><Link to="notes">Notes</Link></>} />
      </>
    );
  }
}
