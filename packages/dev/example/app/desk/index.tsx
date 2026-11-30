import { Redirect } from "@expressive/dev";

export function Page() {
  throw new Redirect("/desk/claim");
}
