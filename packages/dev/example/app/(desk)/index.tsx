import { Redirect, Route } from "@expressive/dev";

export default class Desk extends Route {
  protected Index(): never {
    throw new Redirect("/desk/claim");
  }

  protected Default(): never {
    throw new Redirect("/desk/claim");
  }
}
