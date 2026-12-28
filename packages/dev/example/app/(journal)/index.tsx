import { Route } from "@expressive/dev";
import { asc, type Type } from "@expressive/orm";

import { Entry, Sealed } from "../../api/journal";

class Shown extends Entry {
  get label() {
    return `Entry: ${this.text}`;
  }
}

export default class Journal extends Route {
  tag = Math.random().toString(36).slice(2);
  first?: Shown = undefined;
  shown = "";

  async add() {
    const { tag } = this;
    const { id } = await Shown.insert({ tag, text: "Dune" } as Type.Insert<Shown>);
    const entry = await Shown.one({ id });

    this.first ||= entry;
    this.shown = `${entry.label} #${id} ${entry.written instanceof Date ? "dated" : "undated"}`;
  }

  async list() {
    const { tag, first } = this;
    const entries = await Shown.load({ tag, id: asc() });

    this.shown = `${entries.map(entry => entry.label).join("; ")}${first && entries[0] === first ? " (same first)" : ""}`;
  }

  async edit() {
    await this.first!.set({ text: "Emma" });
  }

  async remove() {
    const { tag, first } = this;

    await first!.delete();
    this.first = undefined;
    this.shown = `${(await Shown.query({ tag })).length} left`;
  }

  async sealed() {
    try {
      await Sealed.load();
      this.shown = "Sealed was read";
    }
    catch (error) {
      this.shown = `Refused: ${(error as Error).message}`;
    }
  }

  render() {
    const { first, shown, add, list, edit, remove, sealed } = this;

    return (
      <>
        <h1>Journal</h1>
        <button onClick={add}>Add</button>
        <button onClick={list}>List</button>
        <button onClick={edit}>Edit</button>
        <button onClick={remove}>Remove</button>
        <button onClick={sealed}>Sealed</button>
        <p>{first ? first.label : "No entry"}</p>
        <output>{shown}</output>
      </>
    );
  }
}
