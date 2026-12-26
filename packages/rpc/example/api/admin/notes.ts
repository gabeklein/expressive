import { Table } from "tally";

export class Note extends Table {
  text = "";
  done = false;

  get secret() {
    return `server only: ${this.text}`;
  }
}
