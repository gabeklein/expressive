import { Current, Forbidden } from "@expressive/dev/server";

import { greeting } from "../../api/vault";

export default () => {
  if (Current.get().cookies.vault != "open") throw new Forbidden("The vault is shut.");

  return true;
};

export async function enter() {
  return greeting(Current.get().cookies.who ?? "guest");
}
