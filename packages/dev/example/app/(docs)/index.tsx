import { Route } from "@expressive/dev";

export default class Docs extends Route {
  params = { path: [] as string[] };

  render() {
    const { path } = this.params;

    return (
      <>
        {this.children}
        <Route as={() => <h1>Docs</h1>} />
        <Route none as={() => <h1>Docs page {path.join("/")}</h1>} />
      </>
    );
  }
}
