import { Gate } from "../server/gate";

export async function welcome() {
  return Gate.get().name;
}
