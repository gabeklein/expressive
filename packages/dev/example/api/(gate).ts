import { Gate } from "../server/gate";

export class Banned extends Error {
  status = 403;
}

export async function welcome() {
  return Gate.get().name;
}
