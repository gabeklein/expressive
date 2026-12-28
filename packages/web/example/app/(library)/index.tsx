import { Route } from "@expressive/dev";

import { Rare } from "../../api/gate/shelf";
import { Book } from "../../api/library";

class Shelved extends Book {
  get label() {
    return `Shelved: ${this.title}`;
  }
}

export default class Library extends Route {
  shown = "";

  async run(task: () => Promise<string>) {
    try {
      this.shown = await task();
    } catch (error) {
      this.shown = (error as Error).message;
    }
  }

  async add() {
    const book = await Shelved.add({ title: "Dune" });

    return `${book.label} #${book.id}`;
  }

  async list() {
    const books = await Shelved.all();

    return books.map(book => book.label).join("; ");
  }

  async rare() {
    const { title, id } = await Rare.add({ title: "Folio" });

    return `Rare: ${title} #${id}`;
  }

  render() {
    const { shown, run, add, list, rare } = this;

    return (
      <>
        <h1>Library</h1>
        <button onClick={() => run(add)}>Add</button>
        <button onClick={() => run(list)}>List</button>
        <button onClick={() => run(rare)}>Rare</button>
        <output>{shown}</output>
      </>
    );
  }
}
