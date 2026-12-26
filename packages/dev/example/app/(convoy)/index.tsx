import { Link, NotFound, Route } from "@expressive/dev";

export default class Convoys extends Route {
  catch(error: Error) {
    this.fallback = <h1>{error instanceof NotFound ? "No such convoy" : error.message}</h1>;
  }

  render() {
    return (
      <section>
        <Link to="/convoy">All convoys</Link>
        {this.children}
        <Route as={List} />
      </section>
    );
  }
}

function List() {
  return (
    <>
      <h1>Convoys</h1>
      <Link to="/convoy/7">Convoy 7</Link>
      <Link to="/convoy/maker/3">Maker 3</Link>
    </>
  );
}
