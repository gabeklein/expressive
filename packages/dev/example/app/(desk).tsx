import { Link, Redirect, Route } from "@expressive/dev";

export default class Desk extends Route {
  params = { rest: [] as string[] };

  render() {
    return (
      <>
        <Route to="claim" as={Claim} />
        <Route none as={() => { throw new Redirect("/desk/claim"); }} />
      </>
    );
  }
}

function Claim() {
  return (
    <>
      <h1>Claim</h1>
      <Link to="/report">File a report</Link>
    </>
  );
}
