import { Link, Route } from "@expressive/dev";
import { set } from "@expressive/mvc";

import { enter } from "../../api/room";

export default class Room extends Route {
  params = { id: "new" };
  id = set(() => (this.params.id == "new" ? "new" : enter(this.params.id)), true);

  render() {
    return (
      <>
        {this.children}
        <Route as={Overview} />
      </>
    );
  }
}

function Overview() {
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
