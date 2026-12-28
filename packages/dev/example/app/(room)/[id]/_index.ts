import { Forbidden } from "@expressive/dev/server";

type Room = { id: string };

export default function (this: Room) {
  if (this.id == "0") throw new Forbidden("Room 0 is closed.");

  return true;
}

export async function topic(): Promise<string>;

export async function topic(this: Room) {
  return `Room ${this.id} is open`;
}
