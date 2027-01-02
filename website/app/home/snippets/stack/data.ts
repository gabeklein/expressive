import { Type, bool, str } from '@expressive/sql';

export class Note extends Type {
  text = str();
  done = bool({ fallback: false });
}

const note = await Note.one({ done: false });

await note.set({ done: true });
