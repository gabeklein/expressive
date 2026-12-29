import { Route } from "@expressive/web";

import { Shelf } from "../api/shelves";

export default class Shelves extends Route {
  shown = "";

  async count() {
    this.shown = `${(await Shelf.query()).length > 0}`;
  }

  render() {
    const { count, shown } = this;

    return (
      <>
        <h1>Shelves</h1>
        <button onClick={count}>Count shelves</button>
        <output>{shown}</output>
      </>
    );
  }
}
