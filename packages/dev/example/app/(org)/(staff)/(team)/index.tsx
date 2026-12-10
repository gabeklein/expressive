import { Route } from "@expressive/dev";

export default class Team extends Route {
  params = { id: "" };

  render() {
    return (
      <>
        {this.children}
        <Route as={() => <h1>Team {this.params.id}</h1>} />
      </>
    );
  }
}
