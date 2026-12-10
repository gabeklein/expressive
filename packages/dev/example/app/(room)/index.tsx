import { Link } from "@expressive/dev";
import { Model } from "@expressive/mvc";

import { enter } from "../../api/room";

export const Params = { id: "new" };

export default class Room extends Model {
  id = Params.id;

  protected async new() {
    const { id } = this;

    if (id != "new") this.id = await enter(id);
  }
}

export function Page() {
  const { id } = Room.get();

  if (id == "new") return <h1>New room</h1>;

  return (
    <>
      <h1>Room {id}</h1>
      <Link to={`/room/${id}/notes`}>Notes</Link> {" | "}
      <Link to="/room/2">Room 2</Link>
    </>
  );
}
