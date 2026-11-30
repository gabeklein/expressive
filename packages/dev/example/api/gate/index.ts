import { Current, Redirect } from "@expressive/dev/server";

import { Gate } from "../../server/gate";

export class Banned extends Error {
  status = 403;
}

export default () => {
  const { gate } = Current.get().cookies;

  if (!gate || gate == "guest") throw new Redirect("/login");
  if (gate == "banned") throw new Banned("Banned from the gate.");

  Gate.new();
};
