import { Model } from "@expressive/mvc";
import { Current, Unauthorized } from "@expressive/rpc";

export default class Session extends Model {
  protected new() {
    if (!Current.get().request.headers.get("authorization")) throw new Unauthorized("Sign in first.");
  }
}
