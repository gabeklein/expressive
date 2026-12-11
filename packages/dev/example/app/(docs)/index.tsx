import { Route } from "@expressive/dev";

export default class Docs extends Route {
  protected Index() {
    return <h1>Docs</h1>;
  }

  protected Default({ path }: { path: string }) {
    return <h1>Docs page {path}</h1>;
  }
}
