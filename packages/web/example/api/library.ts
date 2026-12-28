import { Table } from "tally";

export class Book extends Table {
  title = "";

  get secret() {
    return `kept on the server: ${this.title}`;
  }
}
