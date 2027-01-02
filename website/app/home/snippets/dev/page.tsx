// app/index.tsx
import { Component, set } from "@expressive/mvc";
import { add, list } from "../api/notes";

export default class Notes extends Component {
  notes = set(list);

  async more() {
    this.notes = await add("Walk dog");
  }

  render() {
    const { more, notes } = this;

    return (
      <>
        <ul>{notes.map((note) => <li>{note}</li>)}</ul>
        <button onClick={more}>Add</button>
      </>
    );
  }
}
