import { Model } from "@expressive/mvc";
import { Current, Forbidden } from "@expressive/rpc";

export default class Admin extends Model {
  protected new() {
    if (Current.get().request.headers.get("authorization") !== "Bearer admin") throw new Forbidden("Admins only.");
  }
}
