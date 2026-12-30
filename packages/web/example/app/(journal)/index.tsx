import { Route } from "@expressive/web";
import { Query, asc, type Type } from "@expressive/orm";

import { Entry, byline, latest, shelve } from "../../api/journal";

class Shown extends Entry {
  get label() {
    return `Entry: ${this.text}`;
  }
}

export default class Journal extends Route {
  tag = Math.random().toString(36).slice(2);
  first?: Shown = undefined;
  shown = "";
  signed = false;

  async add() {
    const { tag } = this;
    const { id } = await Shown.insert({ tag, text: "Dune", author: await byline() } as Type.Insert<Shown>);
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

  async latest() {
    const { entry } = await latest(this.tag);

    await entry.set({ text: "Persuasion" });

    this.shown = `${entry instanceof Entry ? "An entry" : "A row"}: ${entry.text}${entry === await Entry.one({ id: entry.id }) ? " (same)" : ""}`;
  }

  async remove() {
    const { tag, first } = this;

    await first!.delete();
    this.first = undefined;
    this.shown = `${(await Shown.query({ tag })).length} left`;
  }

  async sealed() {
    const { Sealed } = await import("../../api/sealed");

    try {
      await Sealed.load();
      this.shown = "Sealed was read";
    }
    catch (error) {
      this.shown = `Refused: ${(error as Error).message}`;
    }
  }

  async count() {
    const { tag } = this;

    const texts = await Query(where => {
      const entry = where(Entry);

      where(where(entry.text).equal("Dune"), where(entry.text).equal("Emma"));
      where(entry.tag).equal(tag);
      where(entry.id).desc();

      return entry.text;
    });

    this.shown = `Counted ${texts.join(", ") || "none"}`;
  }

  async bylines() {
    const { tag } = this;
    const { Author } = await import("../../api/admin/authors");

    const rows = await Query(where => {
      const entry = where(Entry);

      where(entry.tag).equal(tag);
      where(entry.id).asc();

      return { text: entry.text, by: entry.author.name };
    });

    const filed = await Author.query().then(({ length }) => `${length} on file`, error => error.message);

    this.shown = `${rows.map(row => `${row.text} by ${row.by}`).join("; ")} (${filed})`;
  }

  async shelve() {
    const { id } = this.first!;

    await shelve(id);
    await Shown.one({ id });
  }

  async fill() {
    const { tag, first } = this;
    const { entries } = first!.shelf!;

    await entries.insert({ tag, text: "Ulysses" } as Parameters<typeof entries.insert>[0]);
    this.shown = `${await entries.count()} on the shelf`;
  }

  async sign() {
    await import("../../api/admin/authors");
    this.signed = true;
  }

  render() {
    const { first, signed, sign, shelve, fill, shown, add, list, edit, latest, remove, sealed, count, bylines } = this;

    return (
      <>
        <h1>Journal</h1>
        <button onClick={add}>Add</button>
        <button onClick={list}>List</button>
        <button onClick={edit}>Edit</button>
        <button onClick={latest}>Latest</button>
        <button onClick={remove}>Remove</button>
        <button onClick={sealed}>Sealed</button>
        <button onClick={count}>Count</button>
        <button onClick={bylines}>Bylines</button>
        <button onClick={shelve}>Shelve</button>
        <button onClick={fill}>Fill</button>
        <button onClick={sign}>Sign</button>
        <p>{first ? first.label : "No entry"}</p>
        {first && first.shelf && <aside>{first.shelf.name}</aside>}
        {first && first.shelf && <ol>{first.shelf.entries.map(entry => <li key={entry.id}>{entry.text}</li>)}</ol>}
        {first && signed && <footer>by {first.author!.name}</footer>}
        <output>{shown}</output>
      </>
    );
  }
}
