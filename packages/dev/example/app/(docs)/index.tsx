import { Route } from "@expressive/dev";

export default class Docs extends Route {
  Index() {
    return <h1>Docs</h1>;
  }

  Default({ path }: { path: string }) {
    return <h1>Docs page {path}</h1>;
  }
}
