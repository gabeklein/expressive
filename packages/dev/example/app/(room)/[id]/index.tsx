import { Link, Route } from "@expressive/dev";
import { Component, set } from "@expressive/mvc";

import { enter } from "../../../api/room";
import { topic } from "../_index";

export default class Room extends Route {
  id = "new";
  entered = set(() => (this.id == "new" ? "new" : enter(this.id)), true);
  topic = "";

  protected Layout({ children }: { children?: Component.Node }) {
    return (
      <>
        {children}
        <Route as={Pane}>
          <Route to="notes" label="Notes" />
        </Route>
      </>
    );
  }

  protected Index() {
    const { entered: id, topic: said } = this;

    if (id == "new") return <h1>New room</h1>;

    return (
      <>
        <h1>Room {id}</h1>
        <Link to={`/room/${id}/notes`}>Notes</Link> {" | "}
        <Link to="/room/2">Room 2</Link>
        <button onClick={async () => (this.topic = await topic(id))}>Topic</button>
        <output>{said}</output>
      </>
    );
  }
}

function Pane({ children }: { children?: Component.Node }) {
  return <aside>{children}</aside>;
}
