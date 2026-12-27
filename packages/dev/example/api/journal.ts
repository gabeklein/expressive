import { Memory, Type, date, now, one, str } from "@expressive/orm";

import { Author } from "./admin/authors";

export class Entry extends Type {
  author = one(Author, null);
  tag = str();
  text = str();
  written = date({ fallback: now });

  protected static read() {
    return true;
  }

  protected static write() {
    return true;
  }

  get secret() {
    return `kept on the server: ${this.text}`;
  }
}

export class Sealed extends Type {
  text = str();
}

Memory.new({ Author, Entry, Sealed });

export async function byline() {
  const author = await Author.one({ name: "Ann" }, false) ?? await Author.insert({ name: "Ann" });

  return author.id;
}
