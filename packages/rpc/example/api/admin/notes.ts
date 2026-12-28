import { LedgerError } from "ledger";
import { Table, TallyError } from "tally";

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

export class Full extends TallyError {}

export async function fill() {
  throw new Full("No room for another note.");
}
