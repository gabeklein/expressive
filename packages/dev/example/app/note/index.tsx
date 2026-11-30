import { Link } from "@expressive/dev";
import { Model } from "@expressive/mvc";

import { note } from "../../api/(note)";

export const Params = { id: "" };

export default class Note extends Model {
  text = "";

  protected async new() {
    const { id } = Params;

    this.text = await note(id);
  }
}

export function Page() {
  const { text } = Note.get();

  return (
    <>
      <h1>Note</h1>
      <output>{text}</output>
      <Link to="/note/8">Note 8</Link>
    </>
  );
}
