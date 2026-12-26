import { Redirect, Route } from "@expressive/dev";

import "./theme.css";

/** Home and the examples are another build, served beside this one. */
export default class Site extends Route {
  protected Index(): never {
    throw new Redirect("/docs");
  }
}
