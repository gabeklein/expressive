import { LedgerError } from "ledger";
import { Table } from "tally";

export class Note extends Table {
  text = "";
  done = false;

  get secret() {
    return `server only: ${this.text}`;
  }
}

export class Overdrawn extends LedgerError {}

export async function overdraw() {
  throw new Overdrawn("Nothing left to draw.");
}
