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

export class Draft extends Type {
  text = str();
}

Memory.new({ Author, Entry, Draft });

export async function latest(tag: string) {
  return { entry: await Entry.one({ tag }) };
}

let ann: Promise<Pick<Author, "id">> | undefined;

export async function byline() {
  const { id } = await (ann ||= Author.insert({ name: "Ann" }));

  return id;
}
