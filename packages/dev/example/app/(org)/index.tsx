import { Route } from "@expressive/dev";

export default class Org extends Route {
  params = {
    /** The organisation's id. */
    id: ""
  };

  render() {
    return (
      <>
        {this.children}
        <Route as={() => <h1>Org {this.params.id}</h1>} />
      </>
    );
  }
}
