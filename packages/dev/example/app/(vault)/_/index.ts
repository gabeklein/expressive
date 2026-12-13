import { Current, Forbidden } from "@expressive/dev/server";

import { greeting } from "./greet";

export default () => {
  if (Current.get().cookies.vault != "open") throw new Forbidden("The vault is shut.");
};

export async function enter() {
  return greeting(Current.get().cookies.who ?? "guest");
}
