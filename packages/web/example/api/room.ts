import { Forbidden, Redirect } from "@expressive/web/server";

export async function enter(id: string) {
  if (id == "locked") throw new Forbidden("This room is locked.");
  if (id == "old") throw new Redirect("/room/new");
  if (id == "moved") throw new Redirect("/room/1");

  return id;
}
