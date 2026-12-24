import { Link, Route } from "@expressive/dev";
import { set } from "@expressive/mvc";

import { note } from "../../api/note";

export default class Note extends Route {
  id = "";
  text = set(() => note(this.id), true);

  render() {
    return (
      <>
        <h1>Note</h1>
        <output>{this.text}</output>
        <Link to="/note/8">Note 8</Link>
      </>
    );
  }
}
