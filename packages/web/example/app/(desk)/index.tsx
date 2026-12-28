import { Redirect, Route } from "@expressive/web";

export default class Desk extends Route {
  Index(): never {
    throw new Redirect("/desk/claim");
  }

  Default(): never {
    throw new Redirect("/desk/claim");
  }
}
