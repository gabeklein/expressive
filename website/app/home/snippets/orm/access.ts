import { Type, bool, num, str } from "@expressive/sql";

export class Note extends Type {
  owner = num();
  text = str();
  pinned = bool({ fallback: false });

  protected static read(): Type.Rule<Note> {
    return { owner: caller().user };
  }

  protected static write(): Type.Rule<Note> {
    return { owner: caller().user };
  }
}

// in a page
const notes = Note.where({ owner: me.id }, 50);

await notes.insert({ text: "Hello" });
